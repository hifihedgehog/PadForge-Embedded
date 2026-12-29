// Settings, from PadForge's Views/SettingsPage.xaml with SettingsPage.xaml.cs,
// Controls/SettingSearch.cs and Controls/SettingItem.cs (bb59658c8). Line
// numbers are SettingsPage.xaml's unless a file is named.
//
// The page is PadForge's frame (247-325): the title beside the search box,
// and under them the group buttons beside the groups, with the line that
// says no setting matches over the groups. It draws the box's
// SettingsViewModel, Main.Settings in the box's graph, and writes to it as
// PadForge's bindings do: the group a button opens (SelectedSettingsGroup),
// what the search box holds (SettingsSearchText) and each setting.
//
// General draws the Language card (326-377), the Access Code card, which is
// the box's own, the Appearance card with its Theme row and the theme
// gallery under it (380-415), and the Updates card with its Controller
// Database row (504-767).
// The Input group is drawn: Input Engine, Assignment Prompts and Battery
// Alerts (771-1113). Of Data & Privacy (1771-2107) the page draws the
// Community Configs card, the Settings File card and the Diagnostics card:
// its three versions, Record a Problem, Save a Snapshot, and under More
// What to Record, Keep the Last 60 Seconds and Write Typed Letters and
// Numbers as One Key. Of Hardware the page draws the
// Hardware Support card with its Reset All, its Flydigi Enhanced Protocol
// row, its Read Analog Keyboards row, its Read Bliss-Box Adapters row, its
// Drive Keyboard Screens row and its Drive Novint Falcon row (1120-1308).
// The card's other two rows are not drawn: Read Logitech G-Keys (1149-1174)
// and Enable Handheld PC Buttons (1207-1221) cannot apply on a box.
//
// Left out, since the box has no window and no Windows drivers: the Input
// Engine card's row Continue Polling When Window Loses Focus (805-815), and
// the Drivers group with its button (302-306, 1312-1768). That group holds
// the rows of HidHide driver management, the HIDMaestro driver row and
// uninstall, the BthPS3 Bluetooth driver, the Windows MIDI Services runtime
// install and the SteamVR install, and the fold of HidHide Options
// (1673-1767). The Settings File card leaves out Open Folder (1874), which
// opens the folder that holds the settings file on the PC's desktop through
// the shell (OnOpenSettingsFolder, MainWindow.xaml.cs 7022-7033). The box
// keeps that file in its own storage and has no desktop to open a folder
// on. The Diagnostics card's Keep a Diagnostics Log (1972-1987) is left out
// too: its log is a file beside the program, which its Open Log Folder
// opens on the PC's desktop (OpenDiagFolder_Click, SettingsPage.xaml.cs
// 334-347), and nothing on the page reads a file of the box's. A
// recording's Diagnostics Lines part carries the same lines.
//
// The Updates card's rows that update PadForge itself (529-639) run
// PadForge's own UpdateController on the box, with the box's update address,
// download and installer in place of PadForge's GitHub releases and the
// PadForge.exe swap (model/BoxUpdate.cs). They show while the box has an
// update address.
//
// Windows-only: the General group's Window card (417-499): Minimize to
// Tray, Close to Tray, Always Show Tray Icon, Start Minimized, Start at
// Login, which makes a logon task on the PC, and the line saying the
// folder PadForge.exe runs from. The box has no window, tray or logon.
(function () {
    "use strict";

    var S = window.BoxShell;
    var UI = window.BoxUI;
    var Icons = window.BoxIcons;

    function model() { return window.padforge && window.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = BoxWords({
        Common_Save: "Save",                                         // 62
        Common_Delete: "Delete",                                     // 64
        Common_More: "More",                                         // 79
        Common_Clear: "Clear",                                       // 109
        Common_Ms: "ms",                                             // 121
        Common_MinutesZeroNever: "minutes (0 = never)",              // 124
        Common_Hz: "Hz",                                             // 125
        Common_PadForge: "PadForge",                                 // 127
        Extras_CopyAddress: "Copy Address",                          // 500
        Status_ErrorSavingSettings_Format: "Error saving settings: {0}", // 286
        Dashboard_WebAccessCode: "Access Code",                      // 1047
        Dashboard_WebNewAccessCode: "New Code",                      // 1049
        Settings_AnalogKeyboards: "Read Analog Keyboards",           // 1029
        Settings_AnalogKeyboardsTooltip: "Reads how far every key is pressed on analog keyboards from Wooting, Razer, SteelSeries, Keychron, NuPhy, DrunkDeer, AULA, and other makers, each as its own device row. The documentation lists every supported model. Razer keyboards need Razer Synapse running. Most of the others are read over the channel their own configurator uses, so close the configurator while this is on.", // 1030
        Settings_BlissBox: "Read Bliss-Box Adapters",                // 1033
        Settings_BlissBoxTooltip: "Talks to Bliss-Box adapters through their API. Each port\u2019s row names the controller plugged into it and its buttons, reads a DualShock 2\u2019s pressure, rumbles through the adapter\u2019s own motor commands, and offers the Dreamcast screen, Controller Pak, and player number actions. Close the Bliss-Box API Tool and DeviceBuddy while this is on, since they talk to the adapter over the same channel. While this is on, PadForge reads each port in the adapter\u2019s own layout instead of through SDL\u2019s gamepad mapping, so map a port again after turning this on or off.", // 1034
        Settings_Title: "Settings",                                  // 1088
        Settings_Group_General: "General",                           // 1089
        Settings_Group_Input: "Input",                               // 1090
        Settings_Group_Hardware: "Hardware",                         // 1091
        Settings_Group_Data: "Data & Privacy",                       // 1093
        Settings_CommunityConfigs: "Community Configs",              // 4937
        Settings_CommunityConfigsDesc: "Browse community-made Steam Input controller configurations and translate them into PadForge profiles. PadForge sends your search text, the IDs of the games, configs and creators involved, and its version. The anonymous Steam logon also sends your Windows version and a machine ID made from hashes of your Windows installation ID, network adapter addresses, and boot disk serial. No third-party service is involved.", // 4938
        Settings_CommunityConfigs_Line: "PadForge connects to Steam\u2019s servers only when you search, open a config, check imported configs for updates or get a game\u2019s picture. No telemetry, no Steam account.", // 4939
        Settings_WhatIsSent: "What Is Sent",                         // 4940
        Settings_EnableCommunityConfigs: "Enable Community Configs", // 4941
        Settings_ShowLegacyConfigs: "Show Legacy Workshop Configs",  // 4942
        Settings_ShowLegacyConfigsTooltip: "Some older configs have no downloadable file on Steam\u2019s CDN. PadForge lists them with a Legacy badge and reads the copy Steam keeps once you subscribe. Until then, it offers to open the config on Steam Workshop.", // 4943
        Settings_ClearWorkshopCache: "Clear Cached Configs",         // 4944
        Settings_CheckWorkshopUpdates: "Check Imported Profiles for Updates", // 4945
        Settings_SearchPlaceholder: "Search settings",               // 1094
        Settings_SearchNone_Format: "No settings match \u201C{0}\u201D.", // 1095
        Settings_Appearance: "Appearance",                           // 1096
        Settings_AppearanceDesc: "Choose your preferred visual theme.", // 1097
        Settings_Theme: "Theme",                                     // 1098
        Settings_ThemeNew: "New Theme\u2026",                        // 1102
        Settings_ThemeNewTip: "Build a theme from your own colors and a picture, from a Steam game or a file.", // 1103
        Settings_ThemeAdd: "Add Theme\u2026",                        // 1104
        Settings_ThemeAddTip: "List a theme file. PadForge reads it where it is and copies nothing.", // 1105
        Settings_ThemeSaveCopy: "Save a Copy\u2026",                 // 1106
        Settings_ThemeSaveCopyTip: "Write the picked theme to a file you can change or share.", // 1107
        Settings_ThemeEdit: "Edit Theme",                            // 1108
        Settings_InputEngine: "Input Engine",                        // 1153
        Settings_InputEngineDesc: "Configure polling behavior and background processing.", // 1154
        Settings_HardwareSupport: "Hardware Support",                // 1155
        Settings_AutoStart: "Auto-Start Engine on Launch",           // 1156
        Settings_PollingRate: "Polling Rate (Unless a Profile Overrides It)", // 1158
        Settings_PollingRateTooltip_Format: "The engine reads every device and updates the virtual controllers " +
            "this many times a second, from 60 to 10000. A higher rate uses more processor time. On this PC, " +
            "Windows wakes the engine at most {0} times a second, so a higher rate runs several passes at each " +
            "wake. While a profile with its own polling rate is active, that rate applies instead. This value " +
            "returns when the profile deactivates.",                // 1159
        Settings_Updates: "Updates",                                 // 1176
        Settings_UpdatesDesc: "Check GitHub for new versions of PadForge and install them from here, and update " +
            "the controller database. PadForge contacts only GitHub (api.github.com, github.com and its download " +
            "servers, and raw.githubusercontent.com for the controller database), and the address you set under " +
            "the Controller Database row\u2019s Download From. The only data it sends is its own version number " +
            "and, for the controller database, the tag the server gave the last download.", // 1177
        Settings_CheckForUpdates: "Check for Updates Automatically", // 1178
        Settings_CheckForUpdatesTip: "Checks when PadForge starts and every 12 hours after that.", // 1179
        Settings_InstallUpdatesAutomatically: "Install Updates Automatically", // 1180
        Settings_InstallUpdatesAutomaticallyTip: "Downloads new versions in the background and installs them " +
            "the next time PadForge starts.",                        // 1181
        Settings_IncludePreReleases: "Include Pre-Releases",         // 1182
        Settings_IncludePreReleasesTip: "Offers the dev build of the latest commit, or a newer release when " +
            "there is one. The dev build gets fixes and features first and has had less testing.", // 1183
        Settings_CheckNow: "Check Now",                              // 1184
        Settings_InstallAndRestart: "Install and Restart",           // 1185
        Settings_ReleaseNotes: "Release Notes",                      // 1186
        Settings_ControllerDatabase: "Controller Database",          // 1187
        Settings_ControllerDatabaseDesc: "Update Now downloads the community controller database " +
            "(SDL_GameControllerDB) from GitHub, or from the address set under More, and keeps, in the settings " +
            "file, the mappings this version of PadForge lacks. They are in use at once. From another address it " +
            "keeps new mappings only. A new mapping is first used only for a controller that SDL reports as a " +
            "gamepad or as no particular type, that nothing else reads as a gamepad, that is not assigned and that " +
            "is not in Force Raw Joystick Mode. Once in use, it stays in use after the controller is assigned. The " +
            "reset removes the downloaded mappings and sets Download From back to the community\u2019s file, which " +
            "the next Update Now downloads. Your own rows, under More, stay.", // 1188
        Settings_ControllerDatabaseUpdateNow: "Update Now",          // 1189
        Settings_ControllerDatabaseUpdating: "Updating\u2026",       // 1190
        Settings_SettingsFile: "Settings File",                      // 1323
        Settings_SettingsFileDesc: "Save, reload, or reset your configuration.", // 1324
        Settings_Reload: "Reload",                                   // 1325
        Settings_ResetToDefaults: "Reset to Defaults",               // 1326
        Settings_UnsavedChanges: "Unsaved Changes",                  // 1328
        Settings_Diagnostics: "Diagnostics",                         // 1329
        Settings_DiagnosticsDesc: "Version information, plus engine event logging for troubleshooting.", // 1330
        Settings_DiagnosticsSnapshot: "Save a Snapshot\u2026",         // 1333
        // A snapshot takes the system the box runs on, Linux, where PadForge's
        // takes Windows. The box's word script puts Linux in Windows' place in
        // the two snapshot words, in every language (model/PlatformWords.cs,
        // s_keys, and data/words.js).
        Settings_DiagnosticsSnapshotTooltip: "Takes the app, Windows, your devices and settings as they are now, " +
            "with the most recent engine events, and opens them for you to read before you save them. Works " +
            "even when the diagnostics log is off.",                 // 1334
        Settings_RecordProblem: "Record a Problem",                  // 1336
        Settings_RecordProblem_Start: "Start Recording",             // 1337
        Settings_RecordProblem_Stop_Format: "Stop Recording ({0})",  // 1338
        Settings_RecordProblem_Tooltip: "Records until Stop Recording, 30 minutes or a 20 MB zip, then opens " +
            "the recording for you to read before you save it.",     // 1340
        Settings_RecordProblem_Hint: "Start, make the problem happen, then stop. Then read what it holds, part " +
            "by part, and save it where you like. Every key pressed on every device while it records is in it, " +
            "keyboards and mice included. User names, serial numbers, addresses and typed names are replaced " +
            "before anything is written.",                           // 1341
        Settings_RecordProblem_KeepLastMinute: "Keep the Last 60 Seconds", // 1351
        Settings_RecordProblem_KeepLastMinuteTooltip: "While the engine runs, holds in memory the last minute of " +
            "what a recording holds, for a problem that comes once an evening. Save the Last 60 Seconds opens it " +
            "for you to read before you save it.",                   // 1352
        Settings_RecordProblem_SaveLastMinute: "Save the Last 60 Seconds", // 1353
        Settings_RecordProblem_HideTypedKeys: "Write Typed Letters and Numbers as One Key", // 1354
        Settings_RecordProblem_HideTypedKeysTooltip: "A recording writes the letter and number keys that no " +
            "mapping, macro or other setting reads as one key, each press at its own time. Every other key, " +
            "and every key a mapping, macro or other setting reads, is written as pressed.", // 1355
        Settings_More_Diagnostics: "What to record, the last 60 seconds, typed letters", // 1356
        Settings_SaveSnapshot: "Save a Snapshot",                    // 1357
        Settings_SaveSnapshot_Hint: "PadForge, Windows, your devices and settings as they are now, through the " +
            "same review.",                                          // 1358
        Settings_RecordProblem_WhatToRecord: "What to Record",       // 1360
        Settings_RecordProblem_WhatToRecord_Hint: "Every part is on by default. A part turned off is left out of " +
            "the next recording, and the file says which parts it holds.", // 1361
        Settings_RecordProblem_KeepLastMinute_Hint: "For a problem that comes once an evening.", // 1362
        Recording_Part_SettingsAndDevices: "Settings and Devices",   // 1365
        Recording_Part_Input: "Input",                               // 1366
        Recording_Part_Output: "Output",                             // 1367
        Recording_Part_Feedback: "Feedback",                         // 1368
        Recording_Part_Timing: "Timing",                             // 1369
        Recording_Part_WindowAndErrors: "Window and Errors",         // 1370
        Recording_Part_Activity: "Activity",                         // 1371
        Recording_Part_DiagnosticsLines: "Diagnostics Lines",        // 1372
        Settings_AppVersion: "App Version",                          // 1422
        Settings_DotNetRuntime: ".NET Runtime",                      // 1423
        Settings_SdlVersion: "SDL Version",                          // 1424
        Settings_Language: "Language",                               // 1425
        Settings_LanguageDesc: "Choose your preferred display language.", // 1426
        Pad_ResetSection_Format: "Reset {0}",                        // 2087
        Settings_HmInactivityTimeout: "Inactivity Timeout",          // 4034
        Settings_HmInactivityTimeoutTooltip: "Seconds before a virtual controller is destroyed when all of its " +
            "mapped devices are offline. 0 disables. Surviving controllers of the same type shift up to fill " +
            "the gap and re-bind to lower slots.",                   // 4035
        Settings_SecondsZeroNever: "seconds (0 = never)",            // 4036
        Settings_BatteryNotify: "Battery Alerts",                    // 5524
        Settings_BatteryNotifyDesc: "Get notified when a controller\u2019s battery runs low, before it dies mid-game.", // 5525
        Settings_BatteryNotifyEnable: "Notify When Battery Runs Low", // 5526
        Settings_BatteryNotifyThreshold: "Notify at or Below",       // 5527
        Settings_BatteryNotifyVibrate: "Also Vibrate the Controller", // 5528
        Settings_BatteryNotifyTest: "Test Notification",             // 5529
        Settings_BatteryNotifyTestLabel: "Check the Notice",         // 5530
        Settings_BatteryNotifyRepeat: "Repeat the Notice Every",     // 5531
        Settings_BatteryNotifyFull: "Notify When Fully Charged",     // 5532
        Settings_More_BatteryAlerts: "Also Vibrate the Controller, Repeat the Notice Every, Notify When Fully Charged", // 5533
        Settings_AssignOffer: "Assignment Prompts",                  // 5536
        Settings_AssignOfferDesc: "When a device connects while a virtual controller\u2019s page is open, PadForge " +
            "can offer to assign it there, and Home can offer a new device a virtual controller of its own. " +
            "Nothing is assigned until you accept an offer. Keyboards, mice, touchpads, and media keys are " +
            "never offered.",                                        // 5537
        Settings_AssignOfferNew: "Offer New Devices to the Open Virtual Controller", // 5538
        Settings_AssignOfferNew_Tooltip: "Only devices PadForge has never seen before. Devices it already knows " +
            "connect without a prompt.",                             // 5539
        Settings_AssignOfferEmpty: "Offer Any Connecting Device When the Open Virtual Controller Has No Devices", // 5540
        Settings_AssignOfferEmpty_Tooltip: "New or already known. Once the virtual controller has a device " +
            "assigned, this prompt no longer appears.",              // 5541
        Settings_AssignOfferHome: "Offer New Devices on Home",       // 5542
        Settings_AssignOfferHome_Tooltip: "Home asks once about each new device that no virtual controller uses. " +
            "Use It makes a virtual controller for it, and Not Now ends the offer for that device.", // 5543
        Settings_FlydigiEnhanced: "Flydigi Enhanced Protocol",       // 5722
        Settings_FlydigiEnhancedTooltip: "Enables extra buttons and motion sensors on supported Flydigi controllers.", // 5723
        Settings_KeyboardScreens_Title: "Keyboard Screens",          // 6013
        Settings_KeyboardScreens_Desc: "Draws on the screens built into Logitech\u2019s GamePanel keyboards and " +
            "the Mad Catz S.T.R.I.K.E. 7, and on a phone through Logitech Arx Control: the profile, a clock, " +
            "play time, a stopwatch, a picture, or a DualShock 4 or DualSense lightbar\u2019s color. Each " +
            "screen gets its own row on the Devices page, where you set what it shows. The keys beside a screen " +
            "are its row\u2019s buttons.",                           // 6014
        Settings_KeyboardScreens: "Drive Keyboard Screens",          // 6015
        Settings_KeyboardScreensTooltip: "Draws on the Logitech G15, G15 v2, G510, G13, Z-10, GamePanel, and " +
            "G19 screens, on Arx Control, and on the Mad Catz S.T.R.I.K.E. 7. While Logitech Gaming Software " +
            "runs, PadForge draws through it. Without it, PadForge writes the monochrome screens over HID and " +
            "binds WinUSB to the G19\u2019s screen interface. Turning this off gives the G19\u2019s screen back " +
            "to Windows.",                                           // 6016
        Falcon_PickLibrary: "Choose dhd64.dll\u2026",                  // 6153
        Falcon_PickLibrary_Tooltip: "Loads this copy of Force Dimension\u2019s library in place of any other. A " +
            "Falcon open on another copy closes and opens again on this one. The copies the SDK installs are found " +
            "without it.",                                           // 6154
        Falcon_OpenDownload: "Get Force Dimension\u2019s SDK",         // 6159
        Falcon_OpenDownload_Tooltip: "Opens Force Dimension\u2019s SDK download page in your browser. " +
            "PadForge loads the SDK you install and ships none of it.", // 6160
        Settings_Falcon_Title: "Novint Falcon",                      // 6168
        Settings_Falcon_Desc: "Plays games with a Novint Falcon through Force Dimension\u2019s SDK, which you " +
            "install from Force Dimension. The handle is a stick, the grip\u2019s four buttons are buttons, and " +
            "PadForge puts the game\u2019s rumble and effects on the handle as force. The Novint Falcon card " +
            "under each controller\u2019s Rumble & Haptics sets how the Falcon feels.", // 6169
        Settings_Falcon: "Drive Novint Falcon",                      // 6170
        Settings_FalconTooltip: "Opens each Falcon through Force Dimension\u2019s dhd64.dll. An open Falcon " +
            "belongs to PadForge alone, so FalconJoyForce and Force Dimension\u2019s tools cannot open it while " +
            "this is on. Off, PadForge closes every Falcon.",        // 6171
        Settings_More_ControllerDatabase: "Where it downloads from, your own rows", // 7032
        ControllerDatabase_YourRows: "Your Rows",                    // 7033
        ControllerDatabase_YourRowsTip: "Rows you add here, or paste on a device\u2019s SDL Mapping card, win for " +
            "their devices over every other source and stay through the reset.", // 7034
        ControllerDatabase_AddRows: "Add Rows From a File or the Clipboard\u2026", // 7035
        ControllerDatabase_DownloadFrom: "Download From",            // 7042
        ControllerDatabase_DownloadFromNote: "HTTPS only. From an address that is not the community\u2019s, " +
            "PadForge takes new rows only.",                         // 7043
        ControllerDatabase_DownloadFromChange: "Change\u2026",       // 7044
        ControllerDatabase_UseCommunityFile: "Use the Community\u2019s File", // 7045
        Settings_PollingRateCustomBox: "Custom polling rate in hertz", // 7245
        Settings_PollingPicking: "Timing this PC to pick its polling rate\u2026", // 7254
        Settings_PollingPickRate: "Rate",                            // 7261
        Settings_PollingPickProcessor: "Processor"                   // 7262
    });

    // string.Format with the arguments in order, as FormatTextConverter
    // gives them (Converter/FoldSummaryConverters.cs 141-158): an int reads
    // as ToString() writes it, digits with no separators.
    function format(f, args) {
        return f.replace(/\{(\d+)\}/g, function (all, i) { return args[+i] == null ? "" : String(args[+i]); });
    }

    // The groups in their order (SettingsPage.xaml.cs 55-62), each with its
    // button's icon (279-306): the sidebar's Settings and Devices lines,
    // the chip and the shield (Resources/Shell.xaml 16, 19, 57 and 58).
    // The key is the SettingsGroup the box names (SettingsViewModel.cs
    // 2622).
    var GROUPS = [
        { key: "General", words: W.Settings_Group_General, icon: "settings" },
        { key: "Input", words: W.Settings_Group_Input, icon: "devices" },
        { key: "Hardware", words: W.Settings_Group_Hardware, icon: "chip" },
        { key: "Data", words: W.Settings_Group_Data, icon: "shield" }
    ];

    // -- The search (Controls/SettingSearch.cs) --

    // Words (54-57): the query split on white space, as String.Split with
    // no separators splits it (char.IsWhiteSpace), each word kept that
    // holds a letter or a digit (char.IsLetterOrDigit).
    var WHITE = /[\t-\r \u0085\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]+/;
    var LETTER_OR_DIGIT = /[\p{L}\p{Nd}]/u;
    function searchWords(query) {
        return str(query).split(WHITE).filter(function (w) { return LETTER_OR_DIGIT.test(w); });
    }

    // Matches (60-67): every word is in the text, compared as the
    // interface's language compares text with case, accents, width, kana
    // type and symbols set aside (CompareInfo.IndexOf with Loose, 48-49).
    // The page folds both texts and looks for each word in the text: NFKD
    // for width, combining marks dropped for accents, lower case for case,
    // and white space, punctuation and symbols dropped for symbols. Kana
    // type is not folded.
    var IGNORED = /[\p{M}\p{Z}\p{P}\p{S}\p{Cc}\p{Cf}]/gu;
    function fold(s) { return str(s).normalize("NFKD").toLowerCase().replace(IGNORED, ""); }
    function matches(text, words) {
        if (!words.length || !text) return false;
        var t = fold(text);
        for (var i = 0; i < words.length; i++) if (t.indexOf(fold(words[i])) < 0) return false;
        return true;
    }

    // TextOf (75-109): what an item shows and says. Each TextBlock's text,
    // each control's string content (a switch's words, which name the
    // switch and are not drawn), each string tooltip and each Terms in it.
    // A reset button's words are left out, and so is any part collapsed
    // inside the item. A ComboBox gives its tooltip and none of its items,
    // and the rows of a list (st-template) give nothing, since a list's
    // items are not in the logical tree. A NumberBox gives its tooltip and
    // not its digits.
    function textOf(item) {
        var out = [];
        function add(s) { if (s && /\S/.test(s)) out.push(s); }
        function gather(node, isItem) {
            if (node.nodeType === 3) {
                add(node.nodeValue);
                return;
            }
            if (node.nodeType !== 1) return;
            var kind = node.getAttribute("data-ui");
            if (kind === "SettingResetButton") return;
            if (kind === "ComboBox") {
                add(node.getAttribute("data-tip"));
                return;
            }
            if (node.classList.contains("ui-combo") || node.classList.contains("st-template")) return;
            if (!isItem && node.hidden) return;
            if (node.tagName === "INPUT") {
                if (node.type === "checkbox") add(node.getAttribute("aria-label"));
                return;
            }
            add(node.title);
            add(node.getAttribute("data-terms"));
            for (var c = node.firstChild; c; c = c.nextSibling) gather(c, false);
        }
        gather(item, true);
        return out.join(" ");
    }

    // An item (SettingItem.cs): its own rule shows it or not (stOwn), and
    // while the search leaves it out it stays hidden whatever that rule
    // says (IsFilteredOut, 28-37 and 69-74).
    function filterOut(item, out) {
        item.stFiltered = out;
        item.hidden = out || !item.stOwn;
    }
    function holdsItems(part) { return !!part.querySelector(".st-item"); }

    // Walk (156-201): the items under a part, filtered, and how many show.
    // A container's count is its items'. A leaf counts when it matches and
    // its own rule shows it. A fold part with a match inside opens for the
    // search. A More row's word and hint are not its rows' context
    // (180-183).
    function walk(parent, context, words, opened) {
        var count = 0;
        for (var c = parent.firstElementChild; c; c = c.nextElementSibling) {
            if (c.classList.contains("st-item")) {
                if (holdsItems(c)) {
                    var inner = walk(c, context, words, opened);
                    filterOut(c, inner === 0);
                    if (c.stOwn) count += inner;
                } else {
                    var match = matches(textOf(c) + " " + context, words);
                    filterOut(c, !match);
                    if (match && c.stOwn) count++;
                }
            } else if (c.boxFold) {
                var found = walk(c, context, words, opened);
                if (found > 0 && !c.boxFold.expanded) {
                    c.boxFold.showForSearch(true);
                    opened.push(c);
                }
                count += found;
            } else {
                count += walk(c, context, words, opened);
            }
        }
        return count;
    }

    // Filter (115-127): each card under a group's panel is walked with its
    // title, its Terms and the group's name for context, and a card where
    // nothing shows collapses.
    function filter(panel, groupName, words, opened) {
        var shown = 0;
        panel.querySelectorAll(".st-card").forEach(function (card) {
            var context = [card.getAttribute("data-card"), card.getAttribute("data-terms"), groupName]
                .filter(function (s) { return s && /\S/.test(s); }).join(" ");
            var count = walk(card, context, words, opened);
            card.hidden = count === 0;
            shown += count;
        });
        return shown;
    }

    // Clear (131-141): every item and card as the page's own rules have it.
    function clearFilter(panel) {
        panel.querySelectorAll(".st-item").forEach(function (item) { filterOut(item, false); });
        panel.querySelectorAll(".st-card").forEach(function (card) { card.hidden = false; });
    }

    // -- Parts --

    // A SettingItem (SettingItem.cs) with the page's hairline over it, the
    // card's whole width (Rule, 23-27), or with none.
    function settingItem(rule) {
        var item = S.h("div", "st-item" + (rule === false ? "" : " st-rule"));
        item.stOwn = true;
        item.stFiltered = false;
        return item;
    }

    // A card (777-779 and the others): CardBorder with no padding and 14
    // under it (264-271), its title and Terms the search's context, its
    // head a DockPanel 52 tall at the least, 20 in at its start and 10 at
    // its end, with the title at 16 SemiBold (CardTitle, ControllerIcons.xaml
    // 221-226), tipped with the Terms, and Reset All docked at its end,
    // tipped Reset and the card's title, which runs ResetCardCommand with
    // the card's name. A card with no Terms, such as Hardware Support
    // (1122-1123), gives the search its title alone and its title no tooltip.
    function card(m, title, terms, part) {
        var c = S.h("div", "card-border st-card");
        c.setAttribute("data-card", title);
        if (terms) c.setAttribute("data-terms", terms);
        var head = S.h("div", "st-card-head");
        var t = S.h("div", "st-card-title", title);
        if (terms) t.title = terms;
        head.appendChild(t);
        head.appendChild(m.kit.resetAllButton(m.src, m.vm, "ResetCardCommand",
            format(W.Pad_ResetSection_Format, [title]), part));
        c.appendChild(head);
        return c;
    }

    // A row (SettingRow, MinHeight 44) whose label is DzLabel's words, which
    // wrap in the room the row's parts leave (74-78).
    function row(m, label) {
        var r = m.kit.settingRow({ minHeight: 44 });
        r.add(m.kit.rowLabel("st-label", label));
        return r;
    }

    // SettingResetButton for a member, tipped Reset and the row's label.
    function reset(m, prop, label) {
        return m.kit.settingReset(m.src, m.vm, "ResetSettingCommand", label, prop);
    }

    // A switch row: the label, the switch with the same words and the
    // tooltip the markup gives it, and the reset.
    function switchItem(m, prop, label, tip, rule) {
        var item = settingItem(rule);
        var r = row(m, label);
        var sw = m.kit.switchCheck(m.src, m.vm, prop, label, tip);
        r.add(sw, reset(m, prop, label));
        item.appendChild(r);
        item.stSwitch = sw;
        return item;
    }

    // A whole number in the page's NumberBox (52-72): WPF-UI's NumberBox,
    // 64 wide unless asked wider, its digits at the right, corners 6 and
    // no spin buttons, though the arrow keys and Page Up and Down still
    // step it (settings.css). Its Value is bound both ways to an int
    // member and written whenever the box takes a value (UpdateSourceTrigger
    // PropertyChanged): on Enter, when the focus leaves, and on a step.
    // WPF writes a double to an int as Convert.ToInt32 does, to the
    // nearest, a half to the even neighbor, and writes nothing for no
    // value, which no int takes. The box's value shows again a moment
    // later (settle). An answer to one of the box's own writes moves
    // nothing, so steps taken faster than the box answers do not flicker
    // (ours).
    function numberBox(m, prop, o) {
        var box = S.h("span", "st-number" + (o.cls ? " " + o.cls : ""));
        box.setAttribute("data-ui", "NumberBox");
        box.setAttribute("data-min", String(o.min));
        box.setAttribute("data-max", String(o.max));
        if (o.tip) box.title = o.tip;
        var input = m.kit.keyboardRing(m.src, S.h("input", "text-box"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", o.label);
        var v = m.vm[prop];
        input.value = typeof v === "number" ? String(v) : "";
        box.appendChild(input);
        var sent = [];
        function shown(now) {
            if (box.boxNumber && typeof now === "number") box.boxNumber.set(now);
            if (o.after) o.after();
        }
        input.addEventListener("change", function () {
            var value = box.boxNumber ? box.boxNumber.value : null;
            if (typeof value === "number" && isFinite(value)) {
                var whole = m.kit.roundEven(value);
                sent.push(whole);
                m.src.set(m.vm, prop, whole);
            }
            m.src.settle(m.vm, prop, shown, sent);
            if (o.after) o.after();
        });
        m.src.watch(m.vm, prop, function (now) { if (!ours(sent, now)) shown(now); });
        box.stInput = input;
        box.setEnabled = function (on) { input.disabled = !on; };
        return box;
    }

    // A number box with its unit after it (DzPercent, 104-108). The two
    // stay together where a row breaks (ours).
    function withUnit(box, words) {
        var both = S.h("span", "st-number-unit");
        both.appendChild(box);
        both.appendChild(S.h("span", "st-unit", words));
        return both;
    }

    // -- The General group (322-768) --

    function generalGroup(m) {
        return [languageCard(m), accessCodeCard(m), appearanceCard(m), updatesCard(m)];
    }

    // Language (326-377): a card whose head is its title alone, tipped with
    // the language's description, and one item, the Language row. Its
    // ComboBox lists LanguageCatalog's languages (AvailableLanguages), each
    // under its own name, and typing jumps by own name (TextSearch.TextPath).
    // It is 210 wide at the least and gives way when the row is narrow, and
    // with no MaxWidth it takes the row's room (SettingRow.Fills,
    // SettingRow.cs 212-233). The pick is the language's culture
    // (SelectedValuePath Culture), written to SelectedLanguage, which the
    // box takes by its name and puts on at once (SettingsViewModel.cs
    // 102-119). The page then loads again in the new language
    // (shell/shell.js, languageChanged). The reset goes back to the language
    // the box started in (SettingResetCommands.cs 95-99,
    // SettingsViewModel.cs 181-189).
    function languageCard(m) {
        var c = titleCard(W.Settings_Language, W.Settings_LanguageDesc);
        var item = settingItem();
        var r = row(m, W.Settings_Language);
        var fill = S.h("span", "st-language-fill");
        fill.setAttribute("data-fills", "");
        fill.style.minWidth = "210px";
        var select = S.h("select", "st-language-list");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.Settings_Language);
        fill.appendChild(select);
        var langs = [];
        select.boxItemView = function (o, i) { return languageView(langs[i]); };
        function pick() {
            var now = m.vm.SelectedLanguage, at = -1;
            langs.forEach(function (l, i) { if (at < 0 && l && l.Culture === now) at = i; });
            select.selectedIndex = at;
            if (UI && UI.refresh && select.hidden) UI.refresh(select);
        }
        function list() {
            langs = Array.isArray(m.vm.AvailableLanguages) ? m.vm.AvailableLanguages : [];
            while (select.firstChild) select.removeChild(select.firstChild);
            langs.forEach(function (l, i) {
                var o = S.h("option", null, str(l && l.NativeName));
                o.value = String(i);
                select.appendChild(o);
            });
            pick();
        }
        select.addEventListener("change", function () {
            var l = langs[select.selectedIndex];
            if (l && typeof l.Culture === "string" && l.Culture !== "") m.src.set(m.vm, "SelectedLanguage", l.Culture);
            m.src.settle(m.vm, "SelectedLanguage", pick);
        });
        m.src.watch(m.vm, "AvailableLanguages", list);
        m.src.watch(m.vm, "SelectedLanguage", pick);
        list();
        r.add(fill, reset(m, "SelectedLanguage", W.Settings_Language));
        item.appendChild(r);
        c.appendChild(item);
        return c;
    }

    // The list's ItemTemplate (359-369): the language's own name, Galactic
    // Basic's in Aurebesh and every other in the standard body face
    // (LanguageFaceConverter, TextFaces.cs 84-85), and its English name 10
    // after it in the standard body face and the tertiary color, nothing
    // where the two are the same (EnglishNameIfDifferent). Each item
    // declares its own language (CultureLanguageConverter, 350-354), so the
    // browser draws each script in its own font, as WPF does for Chinese,
    // Japanese and Korean (UiLanguage.cs 16-30).
    function languageView(l) {
        var view = S.h("span", "st-language");
        if (!l) return view;
        var own = S.h("span", "st-language-own" + (l.IsAurebesh === true ? " st-aurebesh" : ""), str(l.NativeName));
        if (str(l.Tag)) own.lang = l.Tag;
        view.appendChild(own);
        var english = str(l.EnglishNameIfDifferent);
        if (english) view.appendChild(S.h("span", "st-language-english", english));
        return view;
    }

    // Access Code, the box's own card, since PadForge's window asks for no
    // code. Its row holds the page's address with the code in it and Copy
    // Address, so that a browser that is in can let another device in, and New
    // Code, which signs every other browser out. The words are PadForge's,
    // and the address and its buttons look as they do on the Extras page
    // (ExtrasPage.xaml 183-189, 621-627 and 742-745). The line under the row
    // says what New Code does, which PadForge says in a tooltip of its own
    // (Dashboard_WebAccessCodeHint). The box answers with the address, which
    // names it as this page reached it, and with that line (SendAccessCode,
    // model/PageServer.cs). The card goes when the box answers with no
    // address.
    //
    // New Code asks nothing before it runs, as PadForge's does not. Its answer
    // gives this browser the new cookie, and the page reads the new address.
    // While no answer comes the page asks again, since the box may have made
    // the code, and it then makes no other (NewCode).
    function accessCodeCard(m) {
        var c = titleCard(W.Dashboard_WebAccessCode);
        var item = settingItem();
        var r = row(m, W.Dashboard_WebAccessCode);
        var line = S.h("div", "st-code-line");
        line.setAttribute("data-fills", "");
        var address = S.h("span", "st-code-address");
        address.dir = "ltr";
        var copy = S.h("button", "ui-button st-code-copy", W.Extras_CopyAddress);
        copy.type = "button";
        copy.disabled = true;
        copy.addEventListener("click", function () { S.putOnClipboard({ text: address.textContent }); });
        var renew = S.h("button", "ui-button st-code-copy", W.Dashboard_WebNewAccessCode);
        renew.type = "button";
        renew.disabled = true;
        line.appendChild(address);
        line.appendChild(copy);
        line.appendChild(renew);
        r.add(line);
        item.appendChild(r);
        var under = S.h("div", "st-pick");
        var note = S.h("div", "st-pick-note");
        note.setAttribute("aria-live", "polite");
        under.appendChild(note);
        item.appendChild(under);
        c.appendChild(item);
        function read(isNew) {
            fetch("/api/access-code", { credentials: "same-origin", cache: "no-store" }).then(function (a) {
                return a.ok ? a.json() : {};
            }).then(function (a) {
                if (!str(a.address)) { c.remove(); return; }
                address.textContent = a.address;
                note.textContent = str(a.hint);
                copy.disabled = renew.disabled = false;
                if (isNew) S.say(a.address);
            }, function () { later(function () { read(isNew); }); });
        }
        // An answer that was lost on the way is asked for again while the
        // card is on the page.
        function later(what) {
            setTimeout(function () { if (c.isConnected) what(); }, 2000);
        }
        function ask() {
            fetch("/api/access-code", {
                method: "POST", headers: { "X-PadForge-Page": S.ownName }, credentials: "same-origin", cache: "no-store"
            }).then(function (a) {
                if (a.status !== 500) { read(true); return; }
                a.text().then(function (why) {
                    note.textContent = S.format(W.Status_ErrorSavingSettings_Format, why);
                    renew.disabled = false;
                });
            }, function () { later(ask); });
        }
        renew.addEventListener("click", function () { renew.disabled = true; ask(); });
        read(false);
        return c;
    }

    // Appearance (380-415): a card whose head is its title alone, and one
    // item, the Theme row with the gallery under it (393-412). The row holds
    // its label, New Theme, Add Theme and Save a Copy in a line that fills
    // the row's room and wraps, 12 apart with 8 between lines and 4 over and
    // under (FlexLinePanel, 396-406), and the reset, which puts System back
    // and takes off a picked theme (SettingResetCommands.cs 89-93). New
    // Theme (397-399) opens the builder on the look in force
    // (SettingsPage.xaml.cs 266, ThemeGallery.xaml.cs 332), which
    // pages/theme-builder.js draws. Save a Copy runs the gallery's SaveCopy
    // (SettingsPage.xaml.cs 270, ThemeGallery.xaml.cs 370-395), and the
    // shell saves the file the box writes.
    function appearanceCard(m) {
        var c = titleCard(W.Settings_Appearance, W.Settings_AppearanceDesc);
        var item = settingItem();
        var r = row(m, W.Settings_Theme);
        var line = S.h("div", "st-theme-buttons");
        line.setAttribute("data-fills", "");
        line.appendChild(m.kit.commandButton(m.src, themeButton(W.Settings_ThemeNew, W.Settings_ThemeNewTip),
            m.vm, "NewTheme_Click"));
        line.appendChild(addThemeButton(m));
        line.appendChild(m.kit.commandButton(m.src, themeButton(W.Settings_ThemeSaveCopy, W.Settings_ThemeSaveCopyTip),
            m.vm, "SaveThemeCopy_Click"));
        r.add(line, reset(m, "SelectedThemeIndex", W.Settings_Theme));
        item.appendChild(r);
        item.appendChild(themeGallery(m));
        c.appendChild(item);
        return c;
    }

    function themeButton(words, tip) {
        var b = S.h("button", "ui-button", words);
        b.type = "button";
        b.title = tip;
        return b;
    }

    // Add Theme (400-402): AddTheme_Click runs the gallery's AddTheme
    // (SettingsPage.xaml.cs 268, ThemeGallery.xaml.cs 341-353), whose file
    // dialog offers theme files alone (Settings_ThemeFileFilter, Strings.resx
    // 1115). The press asks this computer for a file of that kind, posts it
    // to the box at /transfer/ marked for an open dialog, and hands its
    // token to AddTheme_Click, which keeps it beside the box's program and
    // answers the dialog with it. A file that holds no theme gets PadForge's
    // notice, which pages/pad-shift.js shows. The tip keeps PadForge's words,
    // though the box keeps a copy of the file, since the page's computer
    // holds the file PadForge would read in place. WPF's file dialog holds
    // the window until it closes, so a second press waits for the first file
    // to reach the box.
    function addThemeButton(m) {
        var b = themeButton(W.Settings_ThemeAdd, W.Settings_ThemeAddTip), uploading = false;
        function sync() { b.disabled = !m.src.has(m.vm, "AddTheme_Click"); }
        sync();
        b.addEventListener("click", function () {
            if (uploading || !m.src.has(m.vm, "AddTheme_Click")) return;
            var input = S.h("input");
            input.type = "file";
            input.accept = ".pftheme";
            input.addEventListener("change", function () {
                var file = input.files && input.files[0];
                if (!file) return;
                uploading = true;
                S.postFiles([file], { title: W.Settings_ThemeAdd, buttons: [b] }).then(function (tokens) {
                    uploading = false;
                    if (tokens.length && m.src.has(m.vm, "AddTheme_Click"))
                        m.src.invoke(m.vm, "AddTheme_Click", { token: tokens[0] });
                });
            });
            input.click();
        });
        return b;
    }

    // The theme gallery (ThemeGallery.xaml, placed at 411): 16 in, 6 over, 8
    // at its end and 2 under. The box builds the tiles with PadForge's lines
    // and sends them whole with the picked one and the note, as the
    // gallery's Shown (model/ThemeGallery.cs). The list (158-176) is a
    // ListBox with no scroll viewer whose tiles wrap. A press of either
    // mouse button on a tile picks it, and so does a drag across tiles with
    // the left button down (ListBoxItem.cs 241-274, ListBox.cs
    // NotifyListItemClicked and NotifyListItemMouseDragged). The arrows move
    // to the nearest tile that way and pick it, with Ctrl they move without
    // picking, and Space picks the tile with the focus (ListBox.cs OnKeyDown, its cases at
    // 342-391 and 424-438, FocusItem and MakeKeyboardSelection, 965-980 and
    // 898-913, and ItemsControl.cs NavigateByLineInternal 1919-2143). The
    // list is one Tab stop, the tile picked or moved to last (TabNavigation
    // Once, ListBox.cs 63, UpdateAnchorAndActionItem). Ctrl with a press or
    // with Space on the picked tile takes the pick off and puts no look on
    // (NotifyListItemClicked's Single case and MakeToggleSelection, 691 and
    // 801), which is not ported. The ring follows the box's pick. Delete on
    // a theme file's tile with the focus takes it off the list
    // (Tiles_PreviewKeyDown, ThemeGallery.xaml.cs 288-301), and so does the
    // tile's Remove (fillTile). Enter there opens the builder on the file,
    // as the tile's Edit does (Edit, 324-329).
    function themeGallery(m) {
        var wrap = S.h("div", "tg-gallery");
        var list = S.h("div", "tg-tiles");
        list.setAttribute("role", "listbox");
        list.setAttribute("aria-label", W.Settings_Theme);
        var note = S.h("div", "tg-note");
        note.hidden = true;
        wrap.appendChild(list);
        wrap.appendChild(note);
        var v = { m: m, list: list, note: note, els: {}, order: [], picked: -1, active: null, dragging: false, finger: false };

        function gallery() {
            var g = m.vm && m.vm.ThemeGallery;
            return g && typeof g === "object" ? g : null;
        }
        function draw() {
            var g = gallery();
            var shown = g && g.Shown && typeof g.Shown === "object" ? g.Shown : null;
            var tiles = shown && Array.isArray(shown.Tiles) ? shown.Tiles : [];
            drawTiles(v, tiles, shown && typeof shown.Picked === "number" ? shown.Picked : -1);
            var words = shown && typeof shown.Note === "string" ? shown.Note : null;
            note.textContent = words || "";
            note.hidden = words === null;
        }
        function pick(el) {
            var g = gallery();
            if (!g || !el || !el.boxTile || el.getAttribute("aria-selected") === "true") return;
            m.src.invoke(g, "Tiles_SelectionChanged", { StockIndex: el.boxTile.StockIndex, Id: el.boxTile.Id });
        }
        // FocusItem with MakeKeyboardSelection: the focus moves, and the
        // tile is picked unless Ctrl is down.
        function moveTo(el, ctrl) {
            if (!el) return;
            v.active = el.boxKey;
            tabStops(v);
            el.focus();
            if (!ctrl) pick(el);
        }

        m.src.listen(list, "pointerdown", function (e) {
            v.finger = e.pointerType === "touch";
            if (v.finger) return;
            var el = tileOf(e.target);
            if (!el || (e.button !== 0 && e.button !== 2)) return;
            v.active = el.boxKey;
            tabStops(v);
            el.focus();
            pick(el);
            if (e.button === 0) v.dragging = true;
        });
        // A finger that comes down on a tile may be about to scroll the
        // page, so its tile is picked on the mousedown the browser sends
        // for a tap and for no scroll.
        m.src.listen(list, "mousedown", function (e) {
            var el = v.finger ? tileOf(e.target) : null;
            v.finger = false;
            if (el) moveTo(el, false);
        });
        // The click of a theme file's Edit or Remove, after its press picked
        // the tile: EditTile_Click or RemoveTile_Click with the tile's Id
        // (303-313).
        m.src.listen(list, "click", function (e) {
            var g = gallery(), button = e.target && e.target.closest ? e.target.closest(".tg-file-button") : null;
            var el = button ? tileOf(button) : null;
            if (!g || !el || !el.boxTile || el.boxTile.IsFile !== true || typeof el.boxTile.Id !== "string") return;
            m.src.invoke(g, button.classList.contains("tg-edit") ? "EditTile_Click" : "RemoveTile_Click", { Id: el.boxTile.Id });
        });
        m.src.listen(list, "pointerover", function (e) {
            var el = tileOf(e.target);
            if (!v.dragging || !el || (e.buttons & 1) === 0 || el === document.activeElement) return;
            moveTo(el, e.ctrlKey);
        });
        ["pointerup", "pointercancel"].forEach(function (type) {
            m.src.listen(document, type, function () { v.dragging = false; });
        });
        m.src.listen(list, "focusin", function (e) {
            var el = tileOf(e.target);
            if (!el) return;
            v.active = el.boxKey;
            tabStops(v);
        });
        // Home, End, Page Up, Page Down and the text search are the shared
        // list's (controls/controls.js, listKeys). The list has no scroll
        // view (169-175), so Page Up and Page Down go to the first or the
        // last line's tile over or under this one. The search reads the
        // tile's SpokenName, its ToString (ThemeGallery.xaml.cs 87).
        function tilesNow() { return v.order.map(function (k) { return v.els[k]; }); }
        UI.listKeys(list, {
            whole: true,
            rows: tilesNow,
            words: function (i) { return str(tilesNow()[i].boxTile.SpokenName); },
            go: function (i, e) { moveTo(tilesNow()[i], e.ctrlKey); }
        });
        m.src.listen(list, "keydown", function (e) {
            if (e.altKey || e.metaKey) return;
            var els = v.order.map(function (k) { return v.els[k]; });
            if (!els.length) return;
            var at = tileOf(document.activeElement);
            var key = e.key, next = null;
            if (key === "ArrowLeft" || key === "ArrowRight" || key === "ArrowUp" || key === "ArrowDown") {
                next = at ? nearest(els, at, key) : els[0];
                if (!next) return;
            } else if (key === " " || key === "Spacebar") {
                if (!at) return;
                pick(at);
                e.preventDefault();
                return;
            } else if (key === "Delete" || key === "Enter") {
                var g = gallery();
                if (!g || !at || !at.boxTile) return;
                m.src.invoke(g, "Tiles_PreviewKeyDown", { StockIndex: at.boxTile.StockIndex, Id: at.boxTile.Id, Key: key });
                if (at.boxTile.IsFile === true) e.preventDefault();
                return;
            } else {
                return;
            }
            e.preventDefault();
            moveTo(next, e.ctrlKey);
        });

        var g = gallery();
        if (g) m.src.watch(g, "Shown", function () { m.src.frame(draw); });
        m.src.watch(m.vm, "ThemeGallery", function () { m.src.frame(draw); });
        draw();
        return wrap;
    }

    function tileOf(node) {
        while (node && node.nodeType === 1) {
            if (node.boxTile) return node;
            if (node.classList && node.classList.contains("tg-tiles")) return null;
            node = node.parentNode;
        }
        return null;
    }

    // The tiles drawn again from the box's list, each tile kept by its
    // StockIndex or its Id, so the one with the focus keeps it. A tile is
    // filled again only when its words or faces changed, since the box
    // sends new objects with new ids each time.
    function drawTiles(v, tiles, picked) {
        var keep = {}, order = [];
        tiles.forEach(function (t, i) {
            if (!t || typeof t !== "object") return;
            var key = t.StockIndex >= 0 ? "s" + t.StockIndex : "t" + str(t.Id);
            if (keep[key]) return;
            var el = v.els[key] || tileItem();
            el.boxKey = key;
            var sig = JSON.stringify(t, function (k, x) { return k === "$id" || k === "$type" ? undefined : x; });
            if (el.boxSig !== sig) fillTile(el, t);
            el.boxSig = sig;
            el.boxTile = t;
            el.setAttribute("aria-selected", i === picked ? "true" : "false");
            keep[key] = el;
            order.push(key);
        });
        Object.keys(v.els).forEach(function (key) {
            if (!keep[key] && v.els[key].parentNode) v.els[key].parentNode.removeChild(v.els[key]);
        });
        // A tile already in its place stays put, since moving the one with
        // the focus would drop the focus.
        order.forEach(function (key, i) {
            if (v.list.children[i] !== keep[key]) v.list.insertBefore(keep[key], v.list.children[i] || null);
        });
        v.els = keep;
        v.order = order;
        v.picked = picked;
        if (v.active && !keep[v.active]) v.active = null;
        tabStops(v);
    }

    // TabNavigation Once: the tile moved to last, else the picked one, else
    // the first, takes the list's one Tab stop.
    function tabStops(v) {
        var stop = v.active && v.els[v.active] ? v.active : null;
        if (!stop && v.picked >= 0 && v.picked < v.order.length) stop = v.order[v.picked];
        if (!stop && v.order.length) stop = v.order[0];
        v.order.forEach(function (key) { v.els[key].tabIndex = key === stop ? 0 : -1; });
    }

    // A ListBoxItem of the gallery (TileItem, 60-154): its name read from
    // the tile's SpokenName, its tooltip the tile's Tip.
    function tileItem() {
        var el = S.h("div", "tg-item");
        el.setAttribute("role", "option");
        el.tabIndex = -1;
        return el;
    }

    function fillTile(el, t) {
        while (el.firstChild) el.removeChild(el.firstChild);
        el.setAttribute("aria-label", str(t.SpokenName));
        if (str(t.Tip)) el.title = t.Tip;
        else el.removeAttribute("title");
        // The ring of the picked tile, 2 out from the tile's own edge, and
        // the tile 140 by 88 with corners of 7 (72-87).
        var ring = S.h("div", "tg-ring");
        var box = S.h("div", "tg-box");
        if (t.Face && typeof t.Face === "object") box.appendChild(face(t.Face, false));
        // System: the other ground's face across the lower right half
        // (80-85).
        if (t.OtherFace && typeof t.OtherFace === "object") box.appendChild(face(t.OtherFace, true));
        ring.appendChild(box);
        el.appendChild(ring);
        el.appendChild(S.h("div", "tg-edge"));
        // A theme file's buttons at the tile's top right, 5 over its top and
        // 1 past its end, shown under the pointer and while the tile is
        // picked (91-103 and 136-149): Edit (93-97), with E70F at 10, which
        // opens the builder on the file, and Remove (98-102), with E711 at 9
        // (TileButton, 41-58). A press on either picks the tile, as WPF's
        // does, since ClickBorder leaves the press to the ListBoxItem it
        // sits in (ClickBorder.cs 82-87, ListBoxItem.cs 241-274). The list's
        // one Tab stop is the tile (TabNavigation Once), so the buttons take
        // no focus of their own.
        if (t.IsFile === true) {
            var buttons = S.h("div", "tg-file-buttons");
            var edit = S.h("div", "tg-file-button tg-edit");
            edit.setAttribute("role", "button");
            edit.title = W.Settings_ThemeEdit;
            edit.appendChild(UI.kindIcon(String.fromCharCode(0xE70F), null, 10));
            buttons.appendChild(edit);
            var remove = S.h("div", "tg-file-button tg-remove");
            remove.setAttribute("role", "button");
            remove.title = W.Common_Delete;
            remove.appendChild(UI.kindIcon(String.fromCharCode(0xE711), null, 9));
            buttons.appendChild(remove);
            el.appendChild(buttons);
        }
        el.appendChild(S.h("div", "tg-name", str(t.Name)));
        if (typeof t.Look === "string") el.appendChild(S.h("div", "tg-look", t.Look));
        if (typeof t.FaultText === "string") el.appendChild(S.h("div", "tg-fault", t.FaultText));
    }

    // One face (TileFace, 19-39): the ground, the window into the picture
    // across the top 67.2, a card with the accent's pill and a line of
    // text, and the three colors as dots.
    function face(f, other) {
        var el = S.h("div", "tg-face" + (other ? " tg-other" : ""));
        // A tile is a picture of the app, kept as drawn under a
        // right-to-left language (ThemeGallery.xaml 20-22).
        el.dir = "ltr";
        el.style.background = str(f.Ground);
        if (f.Picture && typeof f.Picture === "object" && /^\/theme-picture\/[0-9a-f]+$/.test(str(f.Picture.Url))) {
            var pic = S.h("div", "tg-picture");
            el.appendChild(pic);
            windowInto(pic, f.Picture);
        }
        var card = S.h("div", "tg-card");
        card.style.background = str(f.Card);
        card.style.borderColor = str(f.Line);
        var pill = S.h("div", "tg-pill");
        pill.style.background = str(f.Accent);
        var line = S.h("div", "tg-text");
        line.style.background = str(f.TextLine);
        card.appendChild(pill);
        card.appendChild(line);
        el.appendChild(card);
        var dots = S.h("div", "tg-dots");
        [f.Accent, f.Secondary, f.Attention].forEach(function (c) {
            var d = S.h("span", "tg-dot");
            d.style.background = str(c);
            dots.appendChild(d);
        });
        el.appendChild(dots);
        return el;
    }

    // The window into a theme's picture (ThemeTileFace.Of 45-50): the share
    // of the picture's width from At, and all of its height, filling the
    // 140 by 67.2 and cut, never stretched, at the middle (UniformToFill,
    // and a TileBrush's AlignmentX and AlignmentY are Center, TileBrush.cs
    // 376-377). The page's browser decodes the picture, which the box does
    // not.
    function windowInto(el, p) {
        var img = new Image();
        img.onload = function () {
            var w = img.naturalWidth, ht = img.naturalHeight;
            var share = typeof p.Share === "number" ? p.Share : 0, at = typeof p.At === "number" ? p.At : 0;
            if (!(w > 0 && ht > 0 && share > 0)) return;
            var boxW = 140, boxH = 67.2;
            var scale = Math.max(boxW / (share * w), boxH / ht);
            var left = (boxW - share * w * scale) / 2 - at * w * scale, top = (boxH - ht * scale) / 2;
            el.style.backgroundImage = "url(\"" + p.Url + "\")";
            el.style.backgroundSize = (w * scale) + "px " + (ht * scale) + "px";
            el.style.backgroundPosition = left + "px " + top + "px";
        };
        img.src = p.Url;
    }

    // The tile an arrow moves to, as WPF's directional navigation finds it
    // from the focused tile (PredictFocusedElement from ItemsControl.cs
    // 1977, which forgets the last move's baselines, KeyboardNavigation.cs
    // 1283-1297, and FindNextInDirection, 2817-2872). A tile wholly on that
    // side, or level with this one and further along, is a candidate
    // (IsInDirection and IsInRange, 2595-2700). A level tile scores the gap
    // along the move (GetPerpDistance, 2529-2547), any other the distance
    // between the corners that lead (GetDistance, 2553-2591). The lowest
    // score wins, and of two alike the nearer, else the first. None past
    // the list's edge, which keeps the focus (DirectionalNavigation
    // Contained, ListBox.cs 62). Values compare as WPF's DoubleUtil does
    // (Shared/MS/Internal/DoubleUtil.cs 41-147).
    function nearest(els, from, key) {
        var s = from.getBoundingClientRect(), best = null, bestScore = 0, bestDist = 0;
        els.forEach(function (el) {
            if (el === from) return;
            var t = el.getBoundingClientRect(), inDir, inRange, perp, dist;
            if (key === "ArrowRight") {
                inDir = atMost(s.right, t.left);
                inRange = above(t.bottom, s.top) && below(t.top, s.bottom) && above(t.left, s.left);
                perp = t.left - s.left;
                dist = Math.hypot(t.left - s.left, t.top - s.top);
            } else if (key === "ArrowLeft") {
                inDir = atMost(t.right, s.left);
                inRange = above(t.bottom, s.top) && below(t.top, s.bottom) && below(t.right, s.right);
                perp = s.right - t.right;
                dist = Math.hypot(t.right - s.right, t.top - s.top);
            } else if (key === "ArrowUp") {
                inDir = atMost(t.bottom, s.top);
                inRange = above(t.right, s.left) && below(t.left, s.right) && below(t.bottom, s.bottom);
                perp = s.bottom - t.bottom;
                dist = Math.hypot(t.left - s.left, t.bottom - s.bottom);
            } else {
                inDir = atMost(s.bottom, t.top);
                inRange = above(t.right, s.left) && below(t.left, s.right) && above(t.top, s.top);
                perp = t.top - s.top;
                dist = Math.hypot(t.left - s.left, t.top - s.top);
            }
            if (!inDir && !inRange) return;
            var score = inRange ? perp : dist;
            if (best === null || below(score, bestScore) || (alike(score, bestScore) && bestDist > dist)) {
                best = el;
                bestScore = score;
                bestDist = dist;
            }
        });
        return best;
    }
    function alike(a, b) {
        if (a === b) return true;
        var eps = (Math.abs(a) + Math.abs(b) + 10) * 2.2204460492503131e-16, d = a - b;
        return -eps < d && eps > d;
    }
    function below(a, b) { return a < b && !alike(a, b); }
    function above(a, b) { return a > b && !alike(a, b); }
    function atMost(a, b) { return a < b || alike(a, b); }

    // Updates (504-767): the card's head, whose Reset All puts back the
    // three update switches and the controller database
    // (SettingResetCommands.cs 29), the update rows (529-639) and the
    // Controller Database row. The update rows show while the box has an
    // update address, the root's HasUpdateAddress: PadForge's update
    // controller runs only then (model/BoxUpdate.cs, HasFeed), and none of
    // its lines says that no address is set. Install Updates Automatically
    // shows while Check for Updates Automatically is on (603-604).
    function updatesCard(m) {
        var c = card(m, W.Settings_Updates, W.Settings_UpdatesDesc, "Updates");
        var root = window.padforge && window.padforge.model && window.padforge.model.root();
        if (root && root.HasUpdateAddress === true) {
            c.appendChild(updateStatusItem(m));
            c.appendChild(switchItem(m, "CheckForUpdatesAutomatically", W.Settings_CheckForUpdates,
                W.Settings_CheckForUpdatesTip));
            var auto = switchItem(m, "InstallUpdatesAutomatically", W.Settings_InstallUpdatesAutomatically,
                W.Settings_InstallUpdatesAutomaticallyTip);
            var autoShown = function () { ownRule(auto, m.vm.CheckForUpdatesAutomatically === true); };
            m.src.watch(m.vm, ["CheckForUpdatesAutomatically"], autoShown);
            autoShown();
            c.appendChild(auto);
            c.appendChild(switchItem(m, "IncludePreReleaseUpdates", W.Settings_IncludePreReleases,
                W.Settings_IncludePreReleasesTip));
        }
        c.appendChild(databaseItem(m));
        return c;
    }

    // An item's own rule (SettingItem's Visibility), which the search keeps
    // while it leaves the item out (filterOut).
    function ownRule(item, on) {
        item.stOwn = on;
        item.hidden = item.stFiltered || !on;
    }

    // The status (529-601), the first item under the card's head, on the
    // band's fill, its row 56 tall at the least, 20 in at each side and 2
    // over and under. The line: a mark 18 wide with a stroke of 2, 10
    // before the words and 12 before the buttons. The mark is the About
    // mark in the tertiary color, the cold check once this build is the
    // newest (IsUpToDate), and the ember arrow while an update waits
    // (IsUpdateAvailable), whose trigger comes last and so wins. Before any
    // check the words are PadForge, SemiBold, and the version in tabular
    // figures and the cold color. After one they are the status line, in
    // the ember's words color while an update waits. The buttons stand at
    // the row's end, 12 apart and 4 over and under each: Check Now, and
    // while an update waits Install and Restart, the ember accent, 14 in at
    // each side (EmberAccentButton). Each takes a press while its command
    // can run, which IsUpdateBusy stops while a check or a download runs
    // (SettingsViewModel.cs 1219-1230 and 1247-1257). Under them the
    // progress bar, 4 tall, 20 in at each side and 12 over the item's foot,
    // shows while an update downloads.
    // Release Notes stands between the two while an update waits, and opens
    // that update's page in a new tab.
    function updateStatusItem(m) {
        var vm = m.vm, Kit = m.kit;
        var item = settingItem();
        item.classList.add("st-update");
        var r = Kit.settingRow({ minHeight: 56 });
        var line = S.h("div", "st-update-line");
        var mark = S.h("span", "st-update-mark");
        var words = S.h("div", "st-update-words");
        var version = S.h("div", "st-update-version");
        version.appendChild(S.h("span", "st-update-name", W.Common_PadForge));
        version.appendChild(document.createTextNode(" "));
        var number = S.h("span", "st-update-number st-tabular");
        version.appendChild(number);
        var status = S.h("div", "st-update-status");
        status.setAttribute("aria-live", "polite");
        words.appendChild(version);
        words.appendChild(status);
        line.appendChild(mark);
        line.appendChild(words);
        var buttons = S.h("div", "st-update-buttons");
        buttons.setAttribute("data-fills", "");
        var check = S.h("button", "ui-button", W.Settings_CheckNow);
        check.type = "button";
        Kit.commandButton(m.src, check, vm, "CheckForUpdatesNowCommand");
        var install = S.h("button", "ui-button ember-primary st-update-install", W.Settings_InstallAndRestart);
        install.type = "button";
        Kit.commandButton(m.src, install, vm, "InstallUpdateCommand");
        var notes = S.h("button", "ui-button", W.Settings_ReleaseNotes);
        notes.type = "button";
        Kit.commandButton(m.src, notes, vm, "OpenReleaseNotesCommand");
        buttons.appendChild(check);
        buttons.appendChild(notes);
        buttons.appendChild(install);
        r.add(line, buttons);
        item.appendChild(r);
        var bar = S.h("div", "st-update-progress");
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", W.Settings_Updates);
        bar.setAttribute("aria-valuemin", "0");
        bar.setAttribute("aria-valuemax", "100");
        var fill = S.h("div", "st-update-progress-fill");
        bar.appendChild(fill);
        item.appendChild(bar);
        var drawn = null;
        function shown() {
            var text = str(vm.UpdateStatusText);
            var available = vm.IsUpdateAvailable === true;
            var newest = vm.IsUpToDate === true;
            var kind = available ? "download" : newest ? "checkCircle" : "about";
            if (kind !== drawn) {
                mark.replaceChildren(UI.strokeIcon(Icons.LINES[kind], 18, 2));
                drawn = kind;
            }
            mark.classList.toggle("st-update-cold", newest && !available);
            mark.classList.toggle("st-update-ember", available);
            number.textContent = str(vm.VersionNumber);
            version.hidden = text !== "";
            status.textContent = text;
            status.hidden = text === "";
            status.classList.toggle("st-update-ember", available);
            install.hidden = !available;
            notes.hidden = !available;
            var busy = vm.IsUpdateBusy === true;
            check.setEnabled(!busy);
            install.setEnabled(!busy);
            var p = typeof vm.UpdateProgress === "number" ? Math.min(100, Math.max(0, vm.UpdateProgress)) : 0;
            fill.style.setProperty("--share", String(p / 100));
            bar.setAttribute("aria-valuenow", String(p));
            bar.hidden = vm.IsUpdateDownloading !== true;
        }
        m.src.watch(vm, ["UpdateStatusText", "IsUpdateAvailable", "IsUpToDate", "VersionNumber",
            "IsUpdateDownloading", "UpdateProgress", "IsUpdateBusy"], shown);
        shown();
        return item;
    }

    // The Controller Database row (648-765, #600), an item whose Terms are
    // the row's description. The row: its label tipped with the
    // description, Update Now, the status line before it as a row's report
    // stands (RowStatus, 120-129) with tabular figures, and the reset,
    // which empties the section (SettingResetCommands.cs 135). Update Now
    // says Updating while a download runs and takes no press then, as its
    // command cannot run then (SettingsViewModel.cs 1315-1329). Under the
    // row, the line on what the last update came to (675-688), and under
    // More, Download From and Your Rows (699-764).
    function databaseItem(m) {
        var vm = m.vm, Kit = m.kit;
        var item = settingItem();
        item.setAttribute("data-terms", W.Settings_ControllerDatabaseDesc);
        var r = Kit.settingRow({ minHeight: 44 });
        var label = Kit.rowLabel("st-label", W.Settings_ControllerDatabase);
        label.title = W.Settings_ControllerDatabaseDesc;
        var update = S.h("button", "ui-button st-button st-by-reset");
        update.type = "button";
        update.title = W.Settings_ControllerDatabaseDesc;
        Kit.commandButton(m.src, update, vm, "UpdateControllerDatabaseCommand");
        var status = S.h("span", "st-row-status st-tabular");
        status.setAttribute("data-fills", "");
        status.setAttribute("data-aside", "");
        status.setAttribute("data-folds", "");
        status.setAttribute("aria-live", "polite");
        function rowShown() {
            var busy = vm.IsControllerDatabaseUpdating === true;
            update.textContent = busy ? W.Settings_ControllerDatabaseUpdating : W.Settings_ControllerDatabaseUpdateNow;
            update.setEnabled(!busy);
            status.textContent = str(vm.ControllerDatabaseStatus);
            status.hidden = !str(vm.ControllerDatabaseStatus);
        }
        m.src.watch(vm, ["IsControllerDatabaseUpdating", "ControllerDatabaseStatus"], rowShown);
        rowShown();
        r.add(label, update, status, reset(m, "ControllerDatabaseStatus", W.Settings_ControllerDatabase));
        item.appendChild(r);

        // The line under the row (675-688): 13, wrapping, 20 in, 54 at its
        // end and 10 under, in the tertiary color, or the wait color when
        // the update warns, shown while it has words.
        var result = S.h("div", "st-db-result");
        result.setAttribute("aria-live", "polite");
        function resultShown() {
            var t = str(vm.ControllerDatabaseResult);
            result.textContent = t;
            result.hidden = !t;
            result.classList.toggle("st-wait", vm.ControllerDatabaseResultIsWarning === true);
        }
        m.src.watch(vm, ["ControllerDatabaseResult", "ControllerDatabaseResultIsWarning"], resultShown);
        resultShown();
        item.appendChild(result);

        // More (699-764): the row stands at the item's edges with no margin
        // of its own and draws the hairline over itself, and its open part
        // holds Download From, with no hairline over it, and Your Rows.
        var more = Kit.moreRow("Settings.General.ControllerDatabase.More", W.Common_More, W.Settings_More_ControllerDatabase);
        more.classList.add("st-more");
        more.body.appendChild(fromItem(m));
        more.body.appendChild(rowsItem(m));
        item.appendChild(more);
        return item;
    }

    // The grid of a line under the Controller Database row's More (705-712
    // and 731-738): 20 in, 10 at its end and 12 over and under, its label
    // in a column 270 wide, tipped, and its column of words and buttons 20
    // after that. The buttons stand 12 apart, 10 under the words, in a line
    // that wraps (FlexLinePanel, Gap 12, LineGap 12).
    function dbGrid(words, tip) {
        var grid = S.h("div", "st-db-grid");
        var label = S.h("div", "st-label st-db-label", words);
        label.title = tip;
        grid.appendChild(label);
        grid.col = S.h("div", "st-db-col");
        grid.appendChild(grid.col);
        grid.buttons = S.h("div", "st-db-buttons");
        return grid;
    }
    function dbButton(words) {
        var b = S.h("button", "ui-button", words);
        b.type = "button";
        return b;
    }

    // Download From (704-729): the address Update Now downloads from, in
    // the hot ember and wrapping, the note at 13 in the tertiary color 2
    // under it, then Change, which opens the Download From dialog on the
    // box (ChangeDatabaseAddress_Click, SettingsPage.xaml.cs 327-332, model
    // DownloadFrom.cs, pages/devices-sdl.js), and, while an address of the
    // user's stands in place of the community's, Use the Community's File.
    function fromItem(m) {
        var vm = m.vm, Kit = m.kit;
        var item = settingItem(false);
        var grid = dbGrid(W.ControllerDatabase_DownloadFrom, W.ControllerDatabase_DownloadFromNote);
        var address = S.h("div", "st-db-address");
        grid.col.appendChild(address);
        grid.col.appendChild(S.h("div", "st-db-note", W.ControllerDatabase_DownloadFromNote));
        var change = Kit.commandButton(m.src, dbButton(W.ControllerDatabase_DownloadFromChange), vm, "ChangeDatabaseAddress_Click");
        var community = Kit.commandButton(m.src, dbButton(W.ControllerDatabase_UseCommunityFile), vm, "UseCommunityDatabaseCommand");
        grid.buttons.appendChild(change);
        grid.buttons.appendChild(community);
        grid.col.appendChild(grid.buttons);
        item.appendChild(grid);
        function sync() {
            address.textContent = str(vm.ControllerDatabaseAddress);
            community.hidden = vm.HasOwnControllerDatabaseAddress !== true;
        }
        m.src.watch(vm, ["ControllerDatabaseAddress", "HasOwnControllerDatabaseAddress"], sync);
        sync();
        return item;
    }

    // Your Rows (730-762): the line on the user's own rows, and the line on
    // the rows of a profile variable PadForge does not keep while it has
    // words, both at 13 with tabular figures in the tertiary color, then
    // Add Rows and, while the user has rows, Clear, whose command runs only
    // then (SettingsViewModel.cs 1424-1427).
    function rowsItem(m) {
        var vm = m.vm, Kit = m.kit;
        var item = settingItem();
        var grid = dbGrid(W.ControllerDatabase_YourRows, W.ControllerDatabase_YourRowsTip);
        var mine = S.h("div", "st-db-line st-tabular");
        mine.setAttribute("aria-live", "polite");
        var profile = S.h("div", "st-db-line st-tabular");
        profile.setAttribute("aria-live", "polite");
        grid.col.appendChild(mine);
        grid.col.appendChild(profile);
        var add = dbButton(W.ControllerDatabase_AddRows);
        add.addEventListener("click", function () { addRows(m); });
        var clear = Kit.commandButton(m.src, dbButton(W.Common_Clear), vm, "ClearControllerDatabaseMineCommand");
        grid.buttons.appendChild(add);
        grid.buttons.appendChild(clear);
        grid.col.appendChild(grid.buttons);
        item.appendChild(grid);
        function sync() {
            mine.textContent = str(vm.ControllerDatabaseMineStatus);
            profile.textContent = str(vm.ControllerDatabaseProfileRowsStatus);
            profile.hidden = !str(vm.ControllerDatabaseProfileRowsStatus);
            add.disabled = !m.src.has(vm, "AddDatabaseRows_Click");
            var any = vm.HasControllerDatabaseMine === true;
            clear.hidden = !any;
            clear.setEnabled(any);
        }
        m.src.watch(vm, ["ControllerDatabaseMineStatus", "ControllerDatabaseProfileRowsStatus", "HasControllerDatabaseMine"], sync);
        sync();
        return item;
    }

    // Add Rows From a File or the Clipboard (752-754, SettingsPage.xaml.cs
    // 314-323). The dialog opens with the clipboard's text when that text
    // passes the check (319, SdlMappingDialog.xaml.cs 117-118). This
    // computer's clipboard, where the browser lets the page read it, goes
    // on the box's first (SetClipboardText), as the Devices page's Paste
    // SDL Mapping does (pages/devices.js, sdlPaste). Where the browser
    // does not, or the read or its upload fails, the dialog takes what the
    // box's clipboard holds.
    function addRows(m) {
        var md = model(), root = md ? md.root() : null, clip = navigator.clipboard, vm = m.vm;
        if (!md || !m.src.has(vm, "AddDatabaseRows_Click")) return;
        function open() { md.invoke(vm, "AddDatabaseRows_Click"); }
        if (!window.isSecureContext || !clip || !clip.readText || !m.src.has(root, "SetClipboardText")) {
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

    // -- The Input group (771-1113) --

    function inputGroup(m) {
        var cards = [];

        // Input Engine (777-946).
        var engine = card(m, W.Settings_InputEngine, W.Settings_InputEngineDesc, "InputEngine");
        engine.appendChild(switchItem(m, "AutoStartEngine", W.Settings_AutoStart));
        engine.appendChild(pollingItem(m));
        var timeout = settingItem();
        var tr = row(m, W.Settings_HmInactivityTimeout);
        tr.add(withUnit(numberBox(m, "HmInactivityDestroyTimeoutSeconds", {
            min: 0, max: 3600, label: W.Settings_HmInactivityTimeout, tip: W.Settings_HmInactivityTimeoutTooltip
        }), W.Settings_SecondsZeroNever), reset(m, "HmInactivityDestroyTimeoutSeconds", W.Settings_HmInactivityTimeout));
        timeout.appendChild(tr);
        engine.appendChild(timeout);
        cards.push(engine);
        if (m.vm.ComputerKeyboard) cards.push(keyboardCard(m, m.vm.ComputerKeyboard));

        // Assignment Prompts (953-1003).
        var offers = card(m, W.Settings_AssignOffer, W.Settings_AssignOfferDesc, "AssignmentPrompts");
        offers.appendChild(switchItem(m, "AssignOfferNewDevice", W.Settings_AssignOfferNew, W.Settings_AssignOfferNew_Tooltip));
        offers.appendChild(switchItem(m, "AssignOfferEmptySlot", W.Settings_AssignOfferEmpty, W.Settings_AssignOfferEmpty_Tooltip));
        offers.appendChild(switchItem(m, "AssignOfferHome", W.Settings_AssignOfferHome, W.Settings_AssignOfferHome_Tooltip));
        cards.push(offers);

        cards.push(batteryCard(m));
        return cards;
    }

    // The computer's keyboard layout, the box's own (model/KeyboardLayouts.cs):
    // on Windows the computer tells PadForge its layout, and the box cannot
    // see it. Its words come with the pick. A card whose head is its title
    // alone, tipped with the line of help, and one item, built as the
    // Language row above: the label, the list of the layouts by Windows'
    // names, whose pick the box puts in force at once, and the reset, which
    // goes back to the US one. The line of help stands under the row, as the
    // Polling Rate's note does.
    function keyboardCard(m, pick) {
        var label = str(pick.Label), help = str(pick.Description);
        var c = titleCard(label, help);
        var item = settingItem();
        var r = row(m, label);
        var fill = S.h("span", "st-language-fill");
        fill.setAttribute("data-fills", "");
        fill.style.minWidth = "210px";
        var select = S.h("select", "st-layout-list");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", label);
        var layouts = Array.isArray(pick.Choices) ? pick.Choices : [];
        layouts.forEach(function (l) {
            var o = S.h("option", null, str(l && l.Name));
            o.value = str(l && l.Id);
            select.appendChild(o);
        });
        fill.appendChild(select);
        function shown() {
            select.value = str(pick.Layout);
            if (UI && UI.refresh && select.hidden) UI.refresh(select);
        }
        select.addEventListener("change", function () {
            m.src.set(pick, "Layout", select.value);
            m.src.settle(pick, "Layout", shown);
        });
        m.src.watch(pick, "Layout", shown);
        shown();
        r.add(fill, m.kit.settingReset(m.src, pick, "ResetSetting_Click", label));
        item.appendChild(r);
        var under = S.h("div", "st-pick");
        under.appendChild(S.h("div", "st-pick-note", help));
        item.appendChild(under);
        c.appendChild(item);
        return c;
    }

    // The Polling Rate item (826-930): the row, and under it the note on how
    // the rate was picked, the progress of a pick, its links and the how.
    function pollingItem(m) {
        var Kit = m.kit, vm = m.vm, item = settingItem();
        var r = row(m, W.Settings_PollingRate);

        // PollingRateList (829-841): the list of PollingRateChoice entries,
        // 262 wide at the least, whose pick is the entry the box holds
        // (SelectedItem, TwoWay). A pick of a line writes nothing
        // (SettingsViewModel.PollingRate.cs 151-152), and the keys step over
        // the lines (PollingRateListKeys.StepsOverLines, as the shared
        // ComboBox steps over disabled options). Its tooltip says how often
        // the engine is woken (FormatTextConverter over
        // PollingWakesPerSecond).
        var select = S.h("select", "st-rate-list");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.Settings_PollingRate);
        select.style.minWidth = "262px";
        var choices = [];
        select.boxItemView = function (o, i) { return Kit.rateView(choices[i]); };
        function tip() {
            var wakes = vm.PollingWakesPerSecond;
            select.setAttribute("data-tip", typeof wakes === "number" ? format(W.Settings_PollingRateTooltip_Format, [wakes]) : "");
            if (UI && UI.refresh && select.hidden) UI.refresh(select);
        }
        function pick() {
            select.selectedIndex = choices.indexOf(vm.SelectedPollingRateChoice);
            if (UI && UI.refresh && select.hidden) UI.refresh(select);
        }
        // The list keeps its entries and rewords them in place when the
        // pick or the language changes (RewordPollingRateRow, 198-208), so
        // the page watches each entry's words as well as the list.
        var watched = [];
        function list() {
            choices = Array.isArray(vm.PollingRateChoices) ? vm.PollingRateChoices : [];
            while (select.firstChild) select.removeChild(select.firstChild);
            choices.forEach(function (c, i) {
                var line = !c || c.IsSeparator === true;
                var o = S.h("option", line ? "pr-rate-line" : null, line ? "" : str(c.Name));
                o.value = String(i);
                o.disabled = line;
                select.appendChild(o);
                if (!line && watched.indexOf(c) < 0) {
                    watched.push(c);
                    m.src.watch(c, ["Name", "Tag", "HzText", "MsText"], function () { m.src.frame(list); });
                }
            });
            pick();
        }
        select.addEventListener("change", function () {
            var c = choices[select.selectedIndex];
            if (c && c.IsSeparator !== true) m.src.set(vm, "SelectedPollingRateChoice", c);
            m.src.settle(vm, "SelectedPollingRateChoice", pick);
        });
        m.src.watch(vm, "PollingRateChoices", list);
        m.src.watch(vm, "SelectedPollingRateChoice", pick);
        m.src.watch(vm, "PollingWakesPerSecond", tip);
        tip();
        list();

        // The custom rate (842-857): 10 after the list while the rate shows
        // as Custom Rate, the box 86 wide at the least, Hz 8 after it and
        // the time between two passes 8 after that in the secondary text
        // (PollingRateMsConverter over the box's text and value).
        var custom = S.h("span", "st-rate-custom");
        custom.setAttribute("data-folds", "");
        var ms = S.h("span", "st-rate-ms");
        var number = numberBox(m, "PollingRateCustomHz", {
            min: Kit.RATE_LEAST, max: Kit.RATE_MOST, label: W.Settings_PollingRateCustomBox, cls: "st-rate-box",
            after: function () { interval(); }
        });
        function interval() {
            ms.textContent = Kit.rateInterval(number.stInput.value, number.boxNumber ? number.boxNumber.value : null, W.Common_Ms);
        }
        number.stInput.addEventListener("input", interval);
        custom.appendChild(number);
        custom.appendChild(S.h("span", "st-rate-hz", W.Common_Hz));
        custom.appendChild(ms);
        function customShown() {
            custom.hidden = vm.PollingRateIsCustom !== true;
            interval();
        }
        m.src.watch(vm, "PollingRateIsCustom", customShown);
        customShown();

        // The note of a profile that holds its own rate (858-860): in the
        // wait color, beside the list and before it, the part of the row
        // that gives way and wraps (RowStatus, 109-121), shown while it has
        // words.
        var note = S.h("span", "st-row-status st-wait");
        note.setAttribute("data-fills", "");
        note.setAttribute("data-aside", "");
        note.setAttribute("data-folds", "");
        function noteShown() {
            note.textContent = str(vm.PollingOverrideNote);
            note.hidden = !str(vm.PollingOverrideNote);
        }
        m.src.watch(vm, "PollingOverrideNote", noteShown);
        noteShown();

        r.add(select, custom, note, reset(m, "PollingRateHz", W.Settings_PollingRate));
        item.appendChild(r);
        item.appendChild(pickNote(m));
        return item;
    }

    // Under the Polling Rate row (865-928), 20 in at the sides and 12 over
    // the next row. First the note in three runs, the middle one SemiBold
    // in the text color, which a screen reader reads when it changes
    // (LiveText.Polite). Then the progress while a pick measures, the
    // links How It Was Picked (while there is a pick) and Pick Again, and
    // the how, open on asking.
    function pickNote(m) {
        var vm = m.vm;
        var under = S.h("div", "st-pick");
        var line = S.h("div", "st-pick-note");
        line.setAttribute("aria-live", "polite");
        var lead = S.h("span"), bold = S.h("span", "st-pick-bold"), trail = S.h("span");
        line.appendChild(lead);
        line.appendChild(bold);
        line.appendChild(trail);
        under.appendChild(line);

        var bar = progressBar(m, W.Settings_PollingPicking);
        under.appendChild(bar);

        var links = S.h("div", "st-pick-links");
        var how = linkButton(m, "TogglePollingPickHowCommand");
        how.classList.add("st-pick-how-link");
        var again = linkButton(m, "PickPollingRateAgainCommand");
        links.appendChild(how);
        links.appendChild(again);
        under.appendChild(links);

        // The how (879-926): on the control's second fill, 12 by 10 inside,
        // corners 8, its words, then the table of rates under Rate and
        // Processor, each column as wide as its widest cell, the rows the
        // pick took in the hot ember.
        var box = S.h("div", "st-pick-how");
        var howText = S.h("div", "st-pick-how-text");
        var table = S.h("div", "st-pick-table");
        table.appendChild(S.h("span"));
        table.appendChild(S.h("span", "st-pick-head", W.Settings_PollingPickRate));
        table.appendChild(S.h("span", "st-pick-head", W.Settings_PollingPickProcessor));
        var rowsAt = S.h("div", "st-template st-pick-rows");
        table.appendChild(rowsAt);
        box.appendChild(howText);
        box.appendChild(table);
        under.appendChild(box);

        function rows() {
            while (rowsAt.firstChild) rowsAt.removeChild(rowsAt.firstChild);
            (Array.isArray(vm.PollingPickRows) ? vm.PollingPickRows : []).forEach(function (p) {
                var hot = p && p.IsPicked === true ? " st-picked" : "";
                rowsAt.appendChild(S.h("span", "st-pick-cell" + hot, str(p && p.Name)));
                rowsAt.appendChild(S.h("span", "st-pick-cell st-pick-num" + hot, str(p && p.HzText)));
                rowsAt.appendChild(S.h("span", "st-pick-cell st-pick-num" + hot, str(p && p.ShareText)));
            });
        }
        function sync() {
            lead.textContent = str(vm.PollingPickLead);
            bold.textContent = str(vm.PollingPickBold);
            trail.textContent = str(vm.PollingPickTrail);
            bar.setShown(vm.PollingPickMeasuring === true);
            links.hidden = vm.PollingPickLinksShown !== true;
            how.textContent = str(vm.PollingPickHowLink);
            how.hidden = vm.PollingPickHowLinkShown !== true;
            again.textContent = str(vm.PollingPickAgainLink);
            box.hidden = vm.PollingPickHowOpen !== true;
            howText.textContent = str(vm.PollingPickHowText);
            rows();
        }
        m.src.watch(vm, ["PollingPickLead", "PollingPickBold", "PollingPickTrail", "PollingPickMeasuring",
            "PollingPickLinksShown", "PollingPickHowLink", "PollingPickHowLinkShown", "PollingPickAgainLink",
            "PollingPickHowOpen", "PollingPickHowText", "PollingPickRows"], function () { m.src.frame(sync); });
        sync();
        return under;
    }

    // LinkButton (App.xaml 968-989): its words underlined at 13 in the hot
    // ember, in the link's hover color under the pointer, running a command
    // of the box's.
    function linkButton(m, command) {
        var b = S.h("button", "st-link");
        b.type = "button";
        return m.kit.commandButton(m.src, b, m.vm, command);
    }

    // WPF-UI's ProgressBar while it is indeterminate (wpfui
    // Controls/ProgressBar/ProgressBar.xaml 60-108), 4 tall and 6 under the
    // note: its track clear (ProgressBarIndeterminateBackground,
    // ControlFillColorTransparent, wpfui Dark.xaml 553), and inside it, 1
    // in, a glow 200 wide with corners 2 in the accent
    // (ProgressBarForeground, SystemAccentColorPrimary, Dark.xaml 550,
    // ember in PadForge, EmberTheme.cs 105). WPF moves the glow from just
    // out of sight at the start to 200 past the end at 200 a second, whole
    // pixels of travel, then waits a second and starts over, and stops it
    // while the bar is not shown (wpf ProgressBar.cs 220-263 at 3cff265).
    function progressBar(m, name) {
        var bar = S.h("div", "st-progress");
        bar.hidden = true;
        bar.setAttribute("role", "progressbar");
        bar.setAttribute("aria-label", name);
        var clip = S.h("div", "st-progress-clip");
        var glow = S.h("div", "st-progress-glow");
        clip.appendChild(glow);
        bar.appendChild(clip);
        var run = null, width = -1;
        function start() {
            var w = bar.hidden ? 0 : clip.clientWidth;
            if (w === width) return;
            width = w;
            if (run) run.cancel();
            run = null;
            if (w <= 0) return;
            var travel = Math.floor(w + 400) / 200 * 1000, pause = 1000;
            run = glow.animate([
                { transform: "translateX(-200px)", offset: 0 },
                { transform: "translateX(" + (w + 200) + "px)", offset: travel / (travel + pause) },
                { transform: "translateX(" + (w + 200) + "px)", offset: 1 }
            ], { duration: travel + pause, iterations: Infinity });
        }
        var sizer = new ResizeObserver(start);
        sizer.observe(clip);
        m.src.offs.push(function () {
            sizer.disconnect();
            if (run) run.cancel();
        });
        bar.setShown = function (on) {
            if (bar.hidden === !on) return;
            bar.hidden = !on;
            start();
        };
        return bar;
    }

    // Battery Alerts (1009-1110): Notify When Battery Runs Low and its
    // threshold, the test, and under More the vibration, the repeat and the
    // notice when full. The threshold, the test, the vibration and the
    // repeat are enabled while the low notice is on (1043, 1057, 1075 and
    // 1088).
    function batteryCard(m) {
        var vm = m.vm, Kit = m.kit;
        var c = card(m, W.Settings_BatteryNotify, W.Settings_BatteryNotifyDesc, "BatteryAlerts");
        c.appendChild(switchItem(m, "BatteryNotifyEnabled", W.Settings_BatteryNotifyEnable));

        var threshold = settingItem();
        var tr = row(m, W.Settings_BatteryNotifyThreshold);
        var thresholdBox = numberBox(m, "BatteryNotifyThreshold", { min: 5, max: 50, label: W.Settings_BatteryNotifyThreshold });
        tr.add(withUnit(thresholdBox, "%"), reset(m, "BatteryNotifyThreshold", W.Settings_BatteryNotifyThreshold));
        threshold.appendChild(tr);
        c.appendChild(threshold);

        // Check the Notice (1050-1063): Test Notification runs
        // TestBatteryNotify_Click (SettingsPage.xaml.cs 274-275) on the box,
        // and keeps the reset's slot, 44 at its end, so it ends where the
        // card's switches end. It has no reset.
        var test = settingItem();
        var xr = row(m, W.Settings_BatteryNotifyTestLabel);
        var tb = S.h("button", "ui-button st-button", W.Settings_BatteryNotifyTest);
        tb.type = "button";
        Kit.commandButton(m.src, tb, vm, "TestBatteryNotify_Click");
        xr.add(tb);
        test.appendChild(xr);
        c.appendChild(test);

        // More (1064-1109): the More row draws the hairline over itself and
        // over its open part, so the item that holds it and the first row
        // in it draw none.
        var moreItem = settingItem(false);
        var more = Kit.moreRow("Settings.Input.BatteryAlerts.More", W.Common_More, W.Settings_More_BatteryAlerts);
        more.classList.add("st-more");
        var vibrate = switchItem(m, "BatteryNotifyVibrate", W.Settings_BatteryNotifyVibrate, null, false);
        more.body.appendChild(vibrate);
        var repeat = settingItem();
        var rr = row(m, W.Settings_BatteryNotifyRepeat);
        var repeatBox = numberBox(m, "BatteryNotifyRepeatMinutes", { min: 0, max: 60, label: W.Settings_BatteryNotifyRepeat });
        rr.add(withUnit(repeatBox, W.Common_MinutesZeroNever), reset(m, "BatteryNotifyRepeatMinutes", W.Settings_BatteryNotifyRepeat));
        repeat.appendChild(rr);
        more.body.appendChild(repeat);
        more.body.appendChild(switchItem(m, "BatteryNotifyFull", W.Settings_BatteryNotifyFull));
        moreItem.appendChild(more);
        c.appendChild(moreItem);

        function enabled() {
            var on = vm.BatteryNotifyEnabled === true;
            thresholdBox.setEnabled(on);
            tb.setEnabled(on);
            vibrate.stSwitch.setEnabled(on);
            repeatBox.setEnabled(on);
        }
        m.src.watch(vm, "BatteryNotifyEnabled", enabled);
        enabled();
        return c;
    }

    // -- The Hardware group (1114-1309) --

    function hardwareGroup(m) {
        return [hardwareCard(m)];
    }

    // Hardware Support (1120-1308): its title and Reset All, which runs
    // ResetCardCommand with Hardware, and of its rows Flydigi Enhanced
    // Protocol, Read Analog Keyboards, Read Bliss-Box Adapters, Drive
    // Keyboard Screens and Drive Novint Falcon.
    function hardwareCard(m) {
        var c = card(m, W.Settings_HardwareSupport, "", "Hardware");
        c.appendChild(flydigiItem(m));
        c.appendChild(analogKeyboardsItem(m));
        c.appendChild(blissBoxItem(m));
        c.appendChild(keyboardScreensItem(m));
        c.appendChild(falconItem(m));
        return c;
    }

    // Flydigi Enhanced Protocol (1138-1148): the label, the switch over
    // FlydigiEnhancedProtocol with the same words and its tooltip, and the
    // reset. The switch turns SDL's Flydigi driver on and off
    // (MainWindow.xaml.cs 579-580, InputManager.cs 1647-1674). The SDL
    // fork lists that driver with no platform condition
    // (SDL_hidapijoystick_c.h 52 and SDL_hidapijoystick.c 132-134 at
    // 7bd9f13988).
    function flydigiItem(m) {
        return switchItem(m, "FlydigiEnhancedProtocol", W.Settings_FlydigiEnhanced, W.Settings_FlydigiEnhancedTooltip);
    }

    // Read Bliss-Box Adapters (1191-1206): the label, the switch over
    // BlissBoxEnabled with the same words and its tooltip, what the switch
    // reports (BlissBoxStatus) in the wait color, read out politely and
    // shown while it has words, and the reset. The report is RowStatus
    // (115-129), which stands before the switch and is the part of the row
    // that gives way and wraps.
    function blissBoxItem(m) {
        var vm = m.vm;
        var item = settingItem();
        var r = row(m, W.Settings_BlissBox);
        var sw = m.kit.switchCheck(m.src, vm, "BlissBoxEnabled", W.Settings_BlissBox, W.Settings_BlissBoxTooltip);
        var status = S.h("span", "st-row-status st-wait");
        status.setAttribute("data-fills", "");
        status.setAttribute("data-aside", "");
        status.setAttribute("data-folds", "");
        status.setAttribute("aria-live", "polite");
        function statusShown() {
            status.textContent = str(vm.BlissBoxStatus);
            status.hidden = !str(vm.BlissBoxStatus);
        }
        m.src.watch(vm, "BlissBoxStatus", statusShown);
        statusShown();
        r.add(sw, status, reset(m, "BlissBoxEnabled", W.Settings_BlissBox));
        item.appendChild(r);
        return item;
    }

    // Read Analog Keyboards (1175-1190), drawn as Read Bliss-Box Adapters
    // is: the label, the switch over AnalogKeyboardsEnabled with the same
    // words and its tooltip, what the switch reports (AnalogKeyboardsStatus)
    // in the wait color, read out politely and shown while it has words, and
    // the reset. The report says that no supported keyboard was found while
    // the switch is on and no analog keyboard row is open
    // (InputService.cs 6451-6463).
    function analogKeyboardsItem(m) {
        var vm = m.vm;
        var item = settingItem();
        var r = row(m, W.Settings_AnalogKeyboards);
        var sw = m.kit.switchCheck(m.src, vm, "AnalogKeyboardsEnabled", W.Settings_AnalogKeyboards,
            W.Settings_AnalogKeyboardsTooltip);
        var status = S.h("span", "st-row-status st-wait");
        status.setAttribute("data-fills", "");
        status.setAttribute("data-aside", "");
        status.setAttribute("data-folds", "");
        status.setAttribute("aria-live", "polite");
        function statusShown() {
            status.textContent = str(vm.AnalogKeyboardsStatus);
            status.hidden = !str(vm.AnalogKeyboardsStatus);
        }
        m.src.watch(vm, "AnalogKeyboardsStatus", statusShown);
        statusShown();
        r.add(sw, status, reset(m, "AnalogKeyboardsEnabled", W.Settings_AnalogKeyboards));
        item.appendChild(r);
        return item;
    }

    // Drive Keyboard Screens (1229-1251), which the search finds under
    // Keyboard Screens as well, drawn as Read Bliss-Box Adapters is, its
    // label tipped too: the label, the switch over
    // KeyboardScreensEnabled with the same words and its tooltip, what the
    // switch reports (KeyboardScreensStatus), read out politely and shown
    // while it has words, in the wait color while it warns
    // (KeyboardScreensStatusIsWarning, 1240-1246), and the reset. The report
    // says that no screen was found while the switch is on and none is
    // there (KeyboardScreenService.cs 1124-1127). Each screen's own line is
    // on its Devices row. The three buttons under the switch (1252-1264)
    // fetch, pick and serve the S.T.R.I.K.E. 7's Windows library, which the
    // box leaves out.
    function keyboardScreensItem(m) {
        var vm = m.vm;
        var item = settingItem();
        item.setAttribute("data-terms", W.Settings_KeyboardScreens_Title);
        var r = m.kit.settingRow({ minHeight: 44 });
        var label = m.kit.rowLabel("st-label", W.Settings_KeyboardScreens);
        label.title = W.Settings_KeyboardScreens_Desc;
        r.add(label);
        var sw = m.kit.switchCheck(m.src, vm, "KeyboardScreensEnabled", W.Settings_KeyboardScreens,
            W.Settings_KeyboardScreensTooltip);
        var status = S.h("span", "st-row-status");
        status.setAttribute("data-fills", "");
        status.setAttribute("data-aside", "");
        status.setAttribute("data-folds", "");
        status.setAttribute("aria-live", "polite");
        function statusShown() {
            status.textContent = str(vm.KeyboardScreensStatus);
            status.hidden = !str(vm.KeyboardScreensStatus);
            status.classList.toggle("st-wait", vm.KeyboardScreensStatusIsWarning === true);
        }
        m.src.watch(vm, ["KeyboardScreensStatus", "KeyboardScreensStatusIsWarning"], statusShown);
        statusShown();
        r.add(sw, status, reset(m, "KeyboardScreensEnabled", W.Settings_KeyboardScreens));
        item.appendChild(r);
        return item;
    }

    // Drive Novint Falcon (1270-1306), which the search finds under Novint
    // Falcon as well, drawn as Drive Keyboard Screens is: the label, tipped,
    // the switch over NovintFalconEnabled with the same words and its
    // tooltip, what the switch reports (FalconStatus), read out politely and
    // shown while it has words, in the wait color while it warns
    // (FalconStatusIsWarning, 1283), and the reset. The report has a line
    // for the library in use and one for why no Falcon opened while none is
    // open (InputService.Falcon.cs 92-138), so it keeps its line breaks.
    // Each open Falcon's own line is on its Devices row.
    //
    // Under the row, while the switch is on, stand the card's buttons
    // (1293-1305). The first takes the library the user has
    // (PickFalconLibraryCommand). The box opens Force Dimension's library for
    // Linux, so the press asks this computer for the SDK as it was
    // downloaded or for the library in it, posts the file to the box and
    // hands its token to PickFalconLibrary_Click, which answers PadForge's
    // file dialog with it. The report says what came of it. The file picker
    // offers every file, since that library's name ends in its version, which
    // no list of file kinds matches. A file the box could not take, on a full
    // disk say, leaves no token, and the call without one has the box say so
    // in the status bar. A second press waits for the first file to reach the
    // box, as WPF's file dialog holds the window until it closes. The last
    // opens Force Dimension's download page in this browser
    // (OpenFalconDownloadCommand). Install Falcon Driver (1298-1301) shows
    // for a Falcon Windows has no driver for (FalconCanInstallDriver) and is
    // not drawn: on the box the library opens a Falcon itself, with no driver
    // to install.
    function falconItem(m) {
        var vm = m.vm;
        var item = settingItem();
        item.setAttribute("data-terms", W.Settings_Falcon_Title);
        var r = m.kit.settingRow({ minHeight: 44 });
        var label = m.kit.rowLabel("st-label", W.Settings_Falcon);
        label.title = W.Settings_Falcon_Desc;
        r.add(label);
        var sw = m.kit.switchCheck(m.src, vm, "NovintFalconEnabled", W.Settings_Falcon, W.Settings_FalconTooltip);
        var status = S.h("span", "st-row-status st-row-lines");
        status.setAttribute("data-fills", "");
        status.setAttribute("data-aside", "");
        status.setAttribute("data-folds", "");
        status.setAttribute("aria-live", "polite");
        function statusShown() {
            status.textContent = str(vm.FalconStatus);
            status.hidden = !str(vm.FalconStatus);
            status.classList.toggle("st-wait", vm.FalconStatusIsWarning === true);
        }
        m.src.watch(vm, ["FalconStatus", "FalconStatusIsWarning"], statusShown);
        statusShown();
        r.add(sw, status, reset(m, "NovintFalconEnabled", W.Settings_Falcon));
        item.appendChild(r);

        var line = S.h("div", "st-under-buttons");
        var choose = themeButton(W.Falcon_PickLibrary, W.Falcon_PickLibrary_Tooltip), posting = false;
        choose.disabled = !m.src.has(vm, "PickFalconLibrary_Click");
        choose.addEventListener("click", function () {
            var files = window.BoxBlissBox;
            if (posting || !files || !m.src.has(vm, "PickFalconLibrary_Click")) return;
            files.pickFile("", false, function (picked) {
                if (!picked.length || m.src.closed) return;
                posting = true;
                files.postFiles(picked, W.Falcon_PickLibrary).then(function (tokens) {
                    posting = false;
                    if (tokens.length && !m.src.closed && m.src.has(vm, "PickFalconLibrary_Click"))
                        m.src.invoke(vm, "PickFalconLibrary_Click", { token: tokens[0] });
                });
            });
        });
        line.appendChild(choose);
        line.appendChild(m.kit.commandButton(m.src, themeButton(W.Falcon_OpenDownload, W.Falcon_OpenDownload_Tooltip),
            vm, "OpenFalconDownloadCommand"));
        item.appendChild(line);
        function buttonsShown() { line.hidden = vm.NovintFalconEnabled !== true; }
        m.src.watch(vm, "NovintFalconEnabled", buttonsShown);
        buttonsShown();
        return item;
    }

    // -- The Data & Privacy group (1771-2107) --

    function dataGroup(m) {
        return [communityCard(m), fileCard(m), diagnosticsCard(m)];
    }

    // Community Configs (1775-1855): its head its title alone (1785),
    // tipped with the Terms, with no Reset All. Enable Community Configs
    // (1786-1795), then Show Legacy Workshop Configs (1796-1806), a row
    // while the lookup is on, its label DzSubLabel (107-110), 16 in and in
    // the sub row's color, and its switch tipped (1800). Then one item
    // (1816-1854): the line on when PadForge reaches Steam (1817-1818,
    // CardDescription, ControllerIcons.xaml 255-261, 20,12,10,2), What Is
    // Sent (1819-1839), a QuietToggle (App.xaml 1113-1131), 36 tall at the
    // least, corners 6, 10 at its sides and 10 in, whose chevron, 10 by 10
    // and 8 before its words, points at them while closed and down while
    // open, and which opens the whole account under it (1840-1842,
    // 20,2,10,6). The toggle's state is the page's own, as the toggle's is
    // in PadForge (ElementName, 1842). Last, the line of Clear Cached
    // Configs and Check Imported Profiles for Updates (1843-1848), 12
    // apart, 44 tall at the least, 20 in, which run their commands on the
    // box (MainWindow.xaml.cs 7329-7448). Both stay with the lookup off,
    // and the check then answers in the status line (1775-1779).
    function communityCard(m) {
        var vm = m.vm, Kit = m.kit;
        var c = titleCard(W.Settings_CommunityConfigs, W.Settings_CommunityConfigsDesc);
        c.appendChild(switchItem(m, "EnableCommunityConfigLookup", W.Settings_EnableCommunityConfigs));
        var legacy = switchItem(m, "ShowLegacyWorkshopConfigs", W.Settings_ShowLegacyConfigs, W.Settings_ShowLegacyConfigsTooltip);
        legacy.querySelector(".st-label").classList.add("st-sub-label");
        function own() {
            legacy.stOwn = vm.EnableCommunityConfigLookup === true;
            filterOut(legacy, legacy.stFiltered);
        }
        m.src.watch(vm, "EnableCommunityConfigLookup", own);
        own();
        c.appendChild(legacy);
        var item = settingItem();
        item.appendChild(S.h("div", "st-card-description st-community-line", W.Settings_CommunityConfigs_Line));
        var toggle = S.h("button", "st-quiet-toggle");
        toggle.type = "button";
        toggle.setAttribute("aria-expanded", "false");
        toggle.setAttribute("aria-label", W.Settings_WhatIsSent);
        var NS = "http://www.w3.org/2000/svg", chevron = document.createElementNS(NS, "svg");
        chevron.setAttribute("class", "st-chevron");
        chevron.setAttribute("viewBox", "0 0 10 10");
        chevron.setAttribute("aria-hidden", "true");
        chevron.setAttribute("focusable", "false");
        var path = document.createElementNS(NS, "path");
        path.setAttribute("d", "M 3,1 L 7,5 L 3,9");
        chevron.appendChild(path);
        toggle.appendChild(chevron);
        toggle.appendChild(S.h("span", null, W.Settings_WhatIsSent));
        var account = S.h("div", "st-card-description st-what-is-sent", W.Settings_CommunityConfigsDesc);
        account.hidden = true;
        toggle.addEventListener("click", function () {
            var open = toggle.getAttribute("aria-expanded") !== "true";
            toggle.setAttribute("aria-expanded", open ? "true" : "false");
            account.hidden = !open;
        });
        item.appendChild(toggle);
        item.appendChild(account);
        var line = S.h("div", "st-community-buttons");
        [[W.Settings_ClearWorkshopCache, "ClearWorkshopCacheCommand"],
         [W.Settings_CheckWorkshopUpdates, "CheckWorkshopUpdatesCommand"]].forEach(function (p) {
            var b = S.h("button", "ui-button", p[0]);
            b.type = "button";
            line.appendChild(Kit.commandButton(m.src, b, vm, p[1]));
        });
        item.appendChild(line);
        c.appendChild(item);
        return c;
    }

    // A card whose head is its title alone (1863-1864 and 1894-1895):
    // CardTitle, tipped with the Terms where it has some, 20 in, 10 at its
    // end and 16 over and under, with no Reset All.
    function titleCard(title, terms) {
        var c = S.h("div", "card-border st-card");
        c.setAttribute("data-card", title);
        if (terms) c.setAttribute("data-terms", terms);
        var t = S.h("div", "st-card-title st-bare-title", title);
        if (terms) t.title = terms;
        c.appendChild(t);
        return c;
    }

    // Settings File (1859-1884), one item: the settings file's path in the
    // cold color, the line of its buttons, and Unsaved Changes in the wait
    // color while a change waits to be saved (HasUnsavedChanges). Save is
    // the card's main action (EmberAccentButton) and runs SaveCommand,
    // Reload runs ReloadCommand and Reset to Defaults runs ResetCommand,
    // whose handlers on the box are PadForge's (MainWindow.xaml.cs
    // 476-537). Reset to Defaults stands at the line's end in the danger
    // ink on the dark ember edge. PadForge asks nothing before it runs, and
    // neither does the page.
    function fileCard(m) {
        var vm = m.vm, Kit = m.kit;
        var c = titleCard(W.Settings_SettingsFile, W.Settings_SettingsFileDesc);
        var item = settingItem();
        var path = S.h("div", "st-file-path");
        item.appendChild(path);
        var line = S.h("div", "st-file-line");
        [[W.Common_Save, "SaveCommand", " ember-primary"], [W.Settings_Reload, "ReloadCommand", ""],
         [W.Settings_ResetToDefaults, "ResetCommand", " st-reset-defaults"]].forEach(function (p) {
            var b = S.h("button", "ui-button" + p[2], p[0]);
            b.type = "button";
            line.appendChild(Kit.commandButton(m.src, b, vm, p[1]));
        });
        item.appendChild(line);
        var unsaved = S.h("div", "st-unsaved", W.Settings_UnsavedChanges);
        item.appendChild(unsaved);
        function sync() {
            path.textContent = str(vm.SettingsFilePath);
            unsaved.hidden = vm.HasUnsavedChanges !== true;
        }
        m.src.watch(vm, ["SettingsFilePath", "HasUnsavedChanges"], sync);
        sync();
        c.appendChild(item);
        return c;
    }

    // Diagnostics (1890-2106), its first item: the app's build
    // (ApplicationVersion), the .NET runtime's version and SDL's, which the
    // box sets as PadForge's window does as it loads (MainWindow.xaml.cs
    // 3514-3533), each in a row 30 tall at the least (1896-1915). The label
    // is in the secondary color, and the version at 13 with tabular figures
    // stands 44 from the row's end, in the reset's slot.
    function diagnosticsCard(m) {
        var vm = m.vm, Kit = m.kit;
        var c = titleCard(W.Settings_Diagnostics, W.Settings_DiagnosticsDesc);
        var item = settingItem();
        [[W.Settings_AppVersion, "ApplicationVersion"], [W.Settings_DotNetRuntime, "RuntimeVersion"],
         [W.Settings_SdlVersion, "SdlVersion"]].forEach(function (p) {
            var r = Kit.settingRow({ minHeight: 30 });
            var value = S.h("span", "st-version");
            r.add(Kit.rowLabel("st-label st-version-label", p[0]), value);
            item.appendChild(r);
            function sync() { value.textContent = str(vm[p[1]]); }
            m.src.watch(vm, p[1], sync);
            sync();
        });
        c.appendChild(item);
        c.appendChild(recordItem(m));
        c.appendChild(snapshotItem(m));
        c.appendChild(diagnosticsMore(m));
        return c;
    }

    // A row of the Diagnostics card's (1923, 1960, 2002, 2075 and 2092):
    // Ends off and no reach, so its parts stand in order from the left
    // across the item's whole width and the reset at its end
    // (controls/controls.css, SettingRow). The label (DiagnosticsLabel,
    // 83-87) stands in a column 290 wide, 20 before what follows it, and
    // wraps there.
    function diagRow(m, label) {
        var r = m.kit.settingRow({ minHeight: 44 });
        r.setAttribute("data-ends", "false");
        r.style.setProperty("--SettingRow-Reach", "100%");
        var words = m.kit.rowLabel("st-label st-diag-label", label);
        words.setAttribute("data-column", "310");
        r.add(words);
        return r;
    }

    // The line beside a Diagnostics row's label (1925-1931, 1962-1964 and
    // 2077-2079): it fills the room the row leaves, 10 over and under and
    // 12 before what follows, at 13 in the secondary color, wrapping.
    function diagSide(words) {
        var side = S.h("div", "st-diag-side");
        side.setAttribute("data-fills", "");
        side.setAttribute("data-aside", "");
        side.setAttribute("data-folds", "");
        if (words) side.appendChild(S.h("div", "st-diag-hint", words));
        return side;
    }

    // Record a Problem (1916-1956, #600): the hint, the recorder's status
    // line under it in the text color while it has words
    // (ProblemRecordingStatus), and the button in the reset's slot, with
    // tabular figures. The button says Start Recording, and while a
    // recording runs Stop Recording with the time and size the box gives
    // (IsProblemRecording, ProblemRecordingElapsed, 1937-1953, through
    // FormatTextConverter, FoldSummaryConverters.cs 143-155, which gives no
    // words while the time has none). RecordProblem_Click
    // (SettingsPage.xaml.cs 296) runs on the box.
    function recordItem(m) {
        var vm = m.vm;
        var item = settingItem();
        var r = diagRow(m, W.Settings_RecordProblem);
        var side = diagSide(W.Settings_RecordProblem_Hint);
        var status = S.h("div", "st-diag-status");
        status.setAttribute("aria-live", "polite");
        side.appendChild(status);
        var b = S.h("button", "ui-button st-button st-tabular");
        b.type = "button";
        b.title = W.Settings_RecordProblem_Tooltip;
        m.kit.commandButton(m.src, b, vm, "RecordProblem_Click");
        // The time moves every second, in a text that stays the same node:
        // Safari forgets a press whose text is replaced before the mouse
        // button comes up (WebKit's EventHandler.cpp, nodeWillBeRemoved).
        var words = b.appendChild(document.createTextNode(""));
        function shown() {
            var t = str(vm.ProblemRecordingStatus);
            status.textContent = t;
            status.hidden = !t;
            words.data = vm.IsProblemRecording !== true ? W.Settings_RecordProblem_Start
                : typeof vm.ProblemRecordingElapsed === "string" ? format(W.Settings_RecordProblem_Stop_Format, [vm.ProblemRecordingElapsed]) : "";
        }
        m.src.watch(vm, ["ProblemRecordingStatus", "IsProblemRecording", "ProblemRecordingElapsed"], shown);
        shown();
        r.add(side, b);
        item.appendChild(r);
        return item;
    }

    // Save a Snapshot (1957-1971, #600): its hint, and Save a Snapshot... in
    // the reset's slot, which runs SaveDiagSnapshot_Click
    // (SettingsPage.xaml.cs 283-288) on the box.
    function snapshotItem(m) {
        var item = settingItem();
        var r = diagRow(m, W.Settings_SaveSnapshot);
        var b = S.h("button", "ui-button st-button", W.Settings_DiagnosticsSnapshot);
        b.type = "button";
        b.title = W.Settings_DiagnosticsSnapshotTooltip;
        m.kit.commandButton(m.src, b, m.vm, "SaveDiagSnapshot_Click");
        r.add(diagSide(W.Settings_SaveSnapshot_Hint), b);
        item.appendChild(r);
        return item;
    }

    // The Diagnostics card's More (1988-2104), built as Battery Alerts
    // builds its own: What to Record, with no hairline over it, Keep the
    // Last 60 Seconds and Write Typed Letters and Numbers as One Key.
    function diagnosticsMore(m) {
        var vm = m.vm, Kit = m.kit;
        var moreItem = settingItem(false);
        var more = Kit.moreRow("Settings.Data.Diagnostics.More", W.Common_More, W.Settings_More_Diagnostics);
        more.classList.add("st-more");
        more.body.appendChild(whatToRecord(m));

        // Keep the Last 60 Seconds (2074-2090): its hint, Save the Last 60
        // Seconds 12 before the switch while the switch is on, which runs
        // SaveLastMinute_Click (SettingsPage.xaml.cs 298) on the box, the
        // switch and its reset.
        var keep = settingItem();
        var kr = diagRow(m, W.Settings_RecordProblem_KeepLastMinute);
        var save = S.h("button", "ui-button st-diag-save", W.Settings_RecordProblem_SaveLastMinute);
        save.type = "button";
        Kit.commandButton(m.src, save, vm, "SaveLastMinute_Click");
        kr.add(diagSide(W.Settings_RecordProblem_KeepLastMinute_Hint), save,
            Kit.switchCheck(m.src, vm, "ProblemRecordingKeepLastMinute", W.Settings_RecordProblem_KeepLastMinute,
                W.Settings_RecordProblem_KeepLastMinuteTooltip),
            reset(m, "ProblemRecordingKeepLastMinute", W.Settings_RecordProblem_KeepLastMinute));
        function saveShown() { save.hidden = vm.ProblemRecordingKeepLastMinute !== true; }
        m.src.watch(vm, "ProblemRecordingKeepLastMinute", saveShown);
        saveShown();
        keep.appendChild(kr);
        more.body.appendChild(keep);

        // Write Typed Letters and Numbers as One Key (2091-2101): the
        // switch after the label and its reset.
        var typed = settingItem();
        var tr = diagRow(m, W.Settings_RecordProblem_HideTypedKeys);
        tr.add(Kit.switchCheck(m.src, vm, "ProblemRecordingHideTypedKeys", W.Settings_RecordProblem_HideTypedKeys,
            W.Settings_RecordProblem_HideTypedKeysTooltip),
            reset(m, "ProblemRecordingHideTypedKeys", W.Settings_RecordProblem_HideTypedKeys));
        typed.appendChild(tr);
        more.body.appendChild(typed);
        moreItem.appendChild(more);
        return moreItem;
    }

    // What to Record (2001-2073): the label at the top, 12 down, the parts
    // in two columns, each its switch and its word 12 after it, 3 over and
    // under and 16 after, then the hint 6 under them, and the reset at the
    // top, 10 down. The parts can be chosen while no recording runs
    // (CanChooseRecordingParts), and a part's word then shows disabled. A
    // press on a word turns its switch and gives the switch the focus, as
    // a press on a check box's own word does (RecordPartWord, 88-104,
    // RecordPartWord_Click, SettingsPage.xaml.cs 300-309), on the left
    // button's release (MouseLeftButtonUp).
    function whatToRecord(m) {
        var vm = m.vm, Kit = m.kit;
        var item = settingItem(false);
        var r = diagRow(m, W.Settings_RecordProblem_WhatToRecord);
        r.classList.add("st-diag-top");
        var parts = S.h("div", "st-diag-parts");
        parts.setAttribute("data-fills", "");
        parts.setAttribute("data-folds", "");
        parts.setAttribute("data-least", "400");
        var grid = S.h("div", "st-part-grid");
        grid.setAttribute("role", "group");
        grid.setAttribute("aria-label", W.Settings_RecordProblem_WhatToRecord);
        var made = [];
        [["RecordSettingsAndDevices", W.Recording_Part_SettingsAndDevices], ["RecordInput", W.Recording_Part_Input],
         ["RecordOutput", W.Recording_Part_Output], ["RecordFeedback", W.Recording_Part_Feedback],
         ["RecordTiming", W.Recording_Part_Timing], ["RecordWindowAndErrors", W.Recording_Part_WindowAndErrors],
         ["RecordActivity", W.Recording_Part_Activity], ["RecordDiagnosticsLines", W.Recording_Part_DiagnosticsLines]].forEach(function (p) {
            var cell = S.h("div", "st-part");
            var sw = Kit.switchCheck(m.src, vm, p[0], p[1]);
            var word = S.h("span", "st-part-word", p[1]);
            word.addEventListener("mouseup", function (e) {
                if (e.button !== 0) return;
                var input = sw.querySelector("input");
                if (!input || input.disabled) return;
                input.checked = !input.checked;
                input.dispatchEvent(new Event("change", { bubbles: true }));
                input.focus();
            });
            cell.appendChild(sw);
            cell.appendChild(word);
            grid.appendChild(cell);
            made.push({ sw: sw, word: word });
        });
        parts.appendChild(grid);
        parts.appendChild(S.h("div", "st-diag-hint st-part-hint", W.Settings_RecordProblem_WhatToRecord_Hint));
        r.add(parts, reset(m, "ProblemRecordingLeaveOut", W.Settings_RecordProblem_WhatToRecord));
        item.appendChild(r);
        function can() {
            var on = vm.CanChooseRecordingParts !== false;
            made.forEach(function (p) {
                p.sw.setEnabled(on);
                p.word.classList.toggle("disabled", !on);
            });
        }
        m.src.watch(vm, "CanChooseRecordingParts", can);
        can();
        return item;
    }

    // -- The frame (247-325) --

    // What the page wrote to the box and the box has not answered yet. The
    // box answers each write in order with the value it then holds, so an
    // answer to one of the page's own writes moves nothing, and any other
    // value is the box's own or another page's.
    function ours(sent, v) {
        var at = sent.indexOf(v);
        if (at < 0) {
            sent.length = 0;
            return false;
        }
        sent.splice(0, at + 1);
        return true;
    }

    // SettingsSearchBox (279-298): WPF-UI's TextBox with the search line at
    // 14 as its icon, 36 tall at the least, 10 inside at its sides, corners
    // 8, which is the Devices page's search box (pages/devices.css) on a
    // basis of 300. Its text goes to SettingsSearchText as each letter lands
    // (TwoWay, PropertyChanged), and the page applies it at once, as
    // PadForge's view model raises the change in the same call. Escape
    // empties a box that holds text (SearchBox_PreviewKeyDown,
    // SettingsPage.xaml.cs 252-257).
    function searchBox(m) {
        var box = S.h("div", "dv-search st-search");
        var icon = UI.strokeIcon(Icons.LINES.search, 14, 2);
        icon.classList.add("dv-search-icon");
        box.appendChild(icon);
        var slot = S.h("div", "dv-search-slot");
        var hint = S.h("span", "dv-search-hint", W.Settings_SearchPlaceholder);
        hint.setAttribute("aria-hidden", "true");
        var input = S.h("input", "dv-search-input");
        input.type = "text";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("aria-label", W.Settings_SearchPlaceholder);
        slot.appendChild(hint);
        slot.appendChild(input);
        box.appendChild(slot);
        // The clear button (wpfui TextBox.xaml 175-204, TextBox.cs 207-244):
        // 4 from the end while the box has the focus and text. It empties
        // the box and keeps the focus in it.
        var clear = S.h("button", "dv-search-clear");
        clear.type = "button";
        clear.tabIndex = -1;
        clear.hidden = true;
        clear.setAttribute("aria-hidden", "true");
        clear.appendChild(UI.symbol("Dismiss24", 14));
        box.appendChild(clear);
        box.appendChild(S.h("span", "dv-search-accent"));
        var s = m.search = { box: box, input: input, caret: 0 };

        function syncClear() { clear.hidden = !(document.activeElement === input && input.value !== ""); }
        s.sync = function () {
            hint.hidden = input.value !== "";
            syncClear();
        };
        function typed() {
            m.query = input.value;
            if (m.vm) {
                m.sentWords.push(input.value);
                m.src.set(m.vm, "SettingsSearchText", input.value);
            }
            s.sync();
            applyView(m, true);
        }
        m.page.listen(input, "input", typed);
        // OnGotFocus (wpfui TextBox.cs 207-214) puts the caret at the end.
        // A browser selects the whole text on a keyboard focus after the
        // focus event, so the caret is put back a moment later, as on the
        // Devices page (pages/devices.js).
        m.page.keyboardLast();
        m.page.listen(input, "focus", function () {
            var keys = m.page.keyboardLast();
            box.classList.add("focused");
            input.classList.toggle("kb", keys);
            syncClear();
            window.clearTimeout(s.caret);
            if (!keys) return;
            s.caret = window.setTimeout(function () {
                s.caret = 0;
                if (mounted === m && document.activeElement === input) input.setSelectionRange(input.value.length, input.value.length);
            }, 0);
        });
        m.page.listen(input, "blur", function () {
            box.classList.remove("focused");
            input.classList.remove("kb");
            syncClear();
        });
        m.page.listen(input, "keydown", function (e) {
            if (e.key !== "Escape" || input.value === "") return;
            input.value = "";
            typed();
            e.preventDefault();
            e.stopPropagation();
        });
        m.page.listen(clear, "mousedown", function (e) { e.preventDefault(); });
        m.page.listen(clear, "click", function () {
            input.value = "";
            typed();
            input.focus();
        });
        s.sync();
        return box;
    }

    // A group button (SettingsGroupButton, 124-172): its line icon at 16 on
    // a stroke of 1.8, 10 before its name, 38 tall at the least, 14 in and
    // 12 at its end, 2 over the next, corners 8, and the ember bar at its
    // leading edge while its group shows. A press empties the search box
    // and opens its group (Group_Checked, SettingsPage.xaml.cs 176-182). A
    // radio button that is checked already raises no Checked, so a press on
    // the open group's button does nothing. The arrows move the focus to
    // the button above or below, as WPF's directional navigation does.
    function groupButton(m, g) {
        var b = S.h("button", "st-group-button");
        b.type = "button";
        b.setAttribute("role", "radio");
        b.setAttribute("aria-checked", "false");
        b.appendChild(S.h("span", "st-pick-bar"));
        var icon = UI.strokeIcon(Icons.LINES[g.icon], 16, 1.8);
        icon.classList.add("st-group-icon");
        b.appendChild(icon);
        b.appendChild(S.h("span", "st-group-words", g.words));
        m.page.listen(b, "click", function () {
            if (!b.classList.contains("checked")) openGroup(m, g.key);
        });
        m.page.listen(b, "keydown", function (e) {
            var step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
            if (!step) return;
            var at = m.buttons.indexOf(b) + step;
            if (at >= 0 && at < m.buttons.length) m.buttons[at].focus();
            e.preventDefault();
        });
        return b;
    }

    function openGroup(m, key) {
        if (!m.vm) return;
        m.search.input.value = "";
        m.query = "";
        m.group = key;
        m.sentWords.push("");
        m.src.set(m.vm, "SettingsSearchText", "");
        m.sentGroups.push(key);
        m.src.set(m.vm, "SelectedSettingsGroup", key);
        m.search.sync();
        applyView(m, true);
    }

    // ApplyView (SettingsPage.xaml.cs 107-153): the selected group while
    // the box is empty, and while it holds a word the matching rows of
    // every group under their headings, the first heading with nothing over
    // it and the next 16 under the card above. A fold the last search
    // opened is closed first. The line says no setting matches when none
    // does. The group buttons read checked only while the box is empty
    // (SyncGroupButtons, 157-169). A change of the group or the words
    // scrolls the page to its top (Vm_PropertyChanged, 79-83).
    function applyView(m, toTop) {
        m.applyQueued = false;
        m.opened.forEach(function (part) { part.boxFold.endSearch(); });
        m.opened = [];
        var words = searchWords(m.query);
        var searching = words.length > 0;
        var selected = m.group || "General";
        var total = 0, first = true;
        GROUPS.forEach(function (g) {
            var v = m.groups[g.key];
            if (!searching) {
                clearFilter(v.panel);
                v.heading.hidden = true;
                v.panel.hidden = g.key !== selected;
                return;
            }
            var shown = filter(v.panel, g.words, words, m.opened);
            total += shown;
            v.panel.hidden = shown === 0;
            v.heading.hidden = shown === 0;
            if (shown === 0) return;
            v.heading.classList.toggle("st-first", first);
            first = false;
        });
        if (searching && total === 0) {
            m.none.textContent = format(W.Settings_SearchNone_Format, [m.query.trim()]);
            m.none.hidden = false;
        } else {
            m.none.hidden = true;
        }
        m.buttons.forEach(function (b, i) {
            var on = !searching && GROUPS[i].key === selected;
            b.classList.toggle("checked", on);
            b.setAttribute("aria-checked", on ? "true" : "false");
        });
        if (toTop) m.root.scrollTop = 0;
    }

    // A change on the box while the box holds a word filters again on the
    // next frame, as a row whose own rule changes mid-search is filtered
    // too (QueueApply, 84-90 and 100-105).
    function queueApply(m) {
        if (m.applyQueued || !searchWords(m.query).length) return;
        m.applyQueued = true;
        m.src.frame(function () { if (mounted === m && m.applyQueued) applyView(m, false); });
    }

    // -- Mount --

    var mounted = null;
    // The page's place when it was left: PadForge keeps the page and its
    // scroll offset, and only a change of the group or the words scrolls
    // it.
    var kept = 0;

    function mount(root) {
        var Kit = window.BoxPadKit;
        var m = {
            root: root, kit: Kit, page: new Kit.Source(), src: new Kit.Source(), vm: null, query: "",
            group: "General", sentWords: [], sentGroups: [], opened: [], buttons: [], groups: {},
            applyQueued: false, off: null
        };
        mounted = m;

        // PageColumn (264-325): 36 at the sides, 26 over the title, 1040
        // wide at the most at the page's start. The title and the search
        // box share a line that wraps (FlexLinePanel, 266-299).
        var column = S.h("div", "page-column pad-kit st-page");
        var titles = S.h("div", "st-title-line");
        titles.appendChild(S.h("h1", "page-title st-title", W.Settings_Title));
        titles.appendChild(searchBox(m));
        column.appendChild(titles);

        // The group buttons and the groups (301-325), a line that wraps.
        var body = S.h("div", "st-body");
        var list = S.h("div", "st-group-list");
        list.setAttribute("role", "radiogroup");
        GROUPS.forEach(function (g) {
            var b = groupButton(m, g);
            m.buttons.push(b);
            list.appendChild(b);
        });
        body.appendChild(list);

        // GroupsHost (313-325): the rows end at the cards' end and take the
        // card's width (SettingRow.Ends, Reach Infinity).
        var host = S.h("div", "st-groups");
        host.setAttribute("data-setting-row-ends", "");
        m.none = S.h("div", "st-none");
        m.none.setAttribute("role", "status");
        m.none.setAttribute("aria-live", "polite");
        m.none.hidden = true;
        host.appendChild(m.none);
        GROUPS.forEach(function (g) {
            var panel = S.h("section", "st-group");
            panel.hidden = true;
            var heading = S.h("h2", "st-heading", g.words);
            heading.hidden = true;
            panel.appendChild(heading);
            host.appendChild(panel);
            m.groups[g.key] = { panel: panel, heading: heading };
        });
        body.appendChild(host);
        column.appendChild(body);
        root.appendChild(column);

        // Ctrl+F puts the caret in the search box and selects its text
        // (Page_PreviewKeyDown, SettingsPage.xaml.cs 243-250).
        m.page.listen(root, "keydown", function (e) {
            if (!e.ctrlKey || (e.key !== "f" && e.key !== "F")) return;
            m.search.input.focus();
            window.clearTimeout(m.search.caret);
            m.search.caret = 0;
            m.search.input.select();
            e.preventDefault();
        });
        m.page.listen(root, "scroll", function () { if (mounted === m) kept = root.scrollTop; }, { passive: true });

        applyView(m, false);
        var md = model();
        if (md) m.off = md.onGraph(function (r) { if (mounted === m) attach(m, r); });
    }

    // The graph's Settings. The cards are drawn again for each graph, and
    // the page takes the group and the words the box holds.
    function attach(m, r) {
        m.src.close();
        m.src = new m.kit.Source();
        m.opened = [];
        m.sentWords = [];
        m.sentGroups = [];
        var vm = r && r.Main && r.Main.Settings && typeof r.Main.Settings === "object" ? r.Main.Settings : null;
        m.vm = vm;
        GROUPS.forEach(function (g) {
            var v = m.groups[g.key];
            while (v.panel.lastChild !== v.heading) v.panel.removeChild(v.panel.lastChild);
        });
        m.search.input.disabled = !vm;
        if (!vm) {
            applyView(m, false);
            return;
        }
        m.query = str(vm.SettingsSearchText);
        m.group = str(vm.SelectedSettingsGroup) || "General";
        if (m.search.input.value !== m.query) m.search.input.value = m.query;
        m.search.sync();
        generalGroup(m).forEach(function (c) { m.groups.General.panel.appendChild(c); });
        inputGroup(m).forEach(function (c) { m.groups.Input.panel.appendChild(c); });
        hardwareGroup(m).forEach(function (c) { m.groups.Hardware.panel.appendChild(c); });
        dataGroup(m).forEach(function (c) { m.groups.Data.panel.appendChild(c); });
        UI.upgrade(m.root);

        // The box's group and words, from this page or another.
        m.src.watch(vm, "SettingsSearchText", function (v) {
            v = str(v);
            if (ours(m.sentWords, v) || v === m.query) return;
            m.query = v;
            if (m.search.input.value !== v) m.search.input.value = v;
            m.search.sync();
            applyView(m, true);
        });
        m.src.watch(vm, "SelectedSettingsGroup", function (v) {
            v = str(v) || "General";
            if (ours(m.sentGroups, v) || v === m.group) return;
            m.group = v;
            applyView(m, true);
        });
        m.src.watch(vm, "*", function () { if (mounted === m) queueApply(m); });
        applyView(m, false);
        m.root.scrollTop = kept;
    }

    function unmount() {
        var m = mounted;
        if (!m) return;
        // Leaving the page empties the search box (OnIsVisibleChanged,
        // SettingsPage.xaml.cs 95-98), written before the page lets go of
        // the box. Words that change scroll the page to its top (79-83).
        if (m.vm && (m.query !== "" || str(m.vm.SettingsSearchText) !== "")) {
            m.src.set(m.vm, "SettingsSearchText", "");
            kept = 0;
        }
        mounted = null;
        window.clearTimeout(m.search.caret);
        m.src.close();
        m.page.close();
        if (m.off) m.off();
        while (m.root.firstChild) m.root.removeChild(m.root.firstChild);
    }

    // A group's panel, and Reveal (SettingsPage.xaml.cs 240-245), which opens
    // the group that holds the place Search goes to (shell/landing.js).
    window.padforge = window.padforge || {};
    window.padforge.settings = {
        // True once the page is drawn and has opened it.
        open: function (key) {
            if (!mounted || !mounted.vm || !mounted.groups[key]) return false;
            openGroup(mounted, key);
            return true;
        },
        group: function (key) {
            var g = mounted && mounted.groups[key];
            return g && !g.panel.hidden ? g.panel : null;
        }
    };

    // The shell shows a page on each route to it, and hides it on a route
    // elsewhere. A page that shows already stays as it is.
    S.page("settings", {
        show: function (root) {
            if (mounted && mounted.root === root) return;
            unmount();
            mount(root);
        },
        hide: function () {
            unmount();
        }
    });
})();
