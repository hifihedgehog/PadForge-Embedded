// The words PadForge gives the SDL mapping dialog that name Windows as the
// platform a row is for, and the web controller's HTTPS warnings that name
// Windows as what bound or refused its certificate. The box's rows are Linux
// rows, the platform its SDL runs on (lines.json ControllerDatabaseRow.Platform.cs
// and ControllerDatabaseMapping.Platform.cs), and the box's system is Linux,
// so the box reads those words with Linux in Windows' place, in whatever
// language is picked, through PadForge's own seam for a key's value
// (Strings.Designer.cs 118-122).
//
// The Polling Rate group's words also call the machine this PC, and the box
// is no PC. Its words for that group leave the PC out
// (BoxWord), in English, and the page's word script carries them too
// (PageWords). The other words that call the box this PC name it this
// device, and the words that make it another PC name the PC alone. The box's
// words in PadForge's other languages are in words/, one file a language, and
// words/check.py holds each file to the table below.
using System.Collections.Concurrent;
using System.Globalization;
using System.IO;
using System.Text.Json;
using PadForge.Resources.Strings;

namespace BoxModel;

internal static class PlatformWords
{
    /// <summary>The keys whose words name Windows: the check's line for a
    /// row it takes, Add Rows' count and the refusal of rows for another
    /// system (Strings.resx, SdlMappingDialog_), and the web controller's
    /// two HTTPS warnings.</summary>
    static readonly HashSet<string> s_keys = new(StringComparer.Ordinal)
    {
        "SdlMappingDialog_Detail_ItsId_Format", "SdlMappingDialog_Detail_ItsId_One_Format",
        "SdlMappingDialog_Detail_SameProduct_Format", "SdlMappingDialog_Detail_SameProduct_One_Format",
        "SdlMappingDialog_Detail_Other_Format", "SdlMappingDialog_Detail_Other_One_Format",
        "SdlMappingDialog_AddWindows_Format", "SdlMappingDialog_AddWindows_One_Format",
        "SdlMappingDialog_Refused_OtherPlatform",
        // The web controller's HTTPS warnings, which name Windows as what
        // bound or refused the certificate (Strings.resx 96-97,
        // WebControllerServer.cs 412-420): on the box it is Linux that has
        // neither netsh nor a machine store a program may write.
        "Server_HttpsBindFailed", "Server_HttpsListenerRejected_Format",
        // The Pair dialog's DualShock 3 and Move step that registers the pad
        // with the system's Bluetooth, and the fault line for a refused
        // access (Strings.resx 6427 and 6429, Ds3PairingService.cs 71 and
        // 700): on the box it is Linux's Bluetooth, BlueZ, that keeps the
        // record, and Linux that refuses (BoxPairing.cs).
        "Ds3Pair_Step_Register", "Ds3Pair_FaultAccess",
        // The Player Number dialog's line under its title, which names
        // Windows as what sees the port return as a new device (Strings.resx
        // 1944, BlissBoxPlayerDialog.xaml 10): on the box it is Linux that
        // lists the port anew (BlissBox.cs).
        "BlissBoxPlayer_Message",
        // Automation: a pipe the system refused, a program it did not name and
        // a helper it did not start (Strings.resx, Automation_ and Web_).
        "Automation_Status_Failed_Format", "Automation_Request_FromUnknown", "Automation_Result_UnnamedProgram",
        "Web_Helper_Why_NotStarted",
        // The line under Save Snapshot on the Settings page, which names the
        // system a snapshot takes (Strings.resx 1358 at bb59658c8): on the box
        // it is Linux. The rumble tones' playback device, whose System Default is
        // the system's own (5305): on the box it is ALSA's default card.
        // And what the Steam logon sends (4938): SteamKit sends Linux's
        // version and hashes Linux's machine ID, the adapters' addresses and
        // the root partition's ID there (HardwareUtils.cs 166-226).
        "Settings_SaveSnapshot_Hint",
        "Pad_RumbleAudio_OutputDevice_Tooltip", "Settings_CommunityConfigsDesc",
        // The Controller Screen's step that gives an Apex 4 back, and its end
        // for a pad that did not answer as one (Strings.resx 1704 and 1715 at b09a9a31c):
        // on the box it is Linux that has the pad back (shims/BoxApex4.cs).
        "FlydigiScreen_Step_HandingBack", "FlydigiScreen_Fail_NotApex4",
        // A recording that could not be saved where it was to go
        // (RecordingSave.cs 32): on the box it is Linux that refuses.
        "Review_SaveNotWritten",
    };

    /// <summary>Windows as PadForge's translations write it: the name itself,
    /// and the spellings of the Persian, Central Kurdish and Telugu texts
    /// that write it in their own script.</summary>
    static readonly string[] s_windows =
    {
        "Windows",
        "\u0648\u06cc\u0646\u062f\u0648\u0632",
        "\u0648\u06cc\u0646\u062f\u06c6\u0632",
        "\u0c35\u0c3f\u0c02\u0c21\u0c4b\u0c38\u0c4d",
    };

    /// <summary>The Polling Rate group's words with this PC left out: the
    /// list's tag (Strings.resx 7246 at bb59658c8), the note under the list (7248-7252,
    /// 7254, 7258, 7263), How It Was Picked (7259-7260, 7264) and the list's
    /// tooltip (1159). The tooltip also drops its sentence on how often
    /// Windows wakes the engine: the box's timer wakes the engine for each
    /// pass, measured on a Pi 400 at 1,000, 2,000, 3,999 and 7,997 wakes a
    /// second for passes due every 1 ms, 500, 250 and 125 microseconds, where
    /// the sentence gives the 1,000 that TimerGrid falls back to
    /// (InputManager.cs 2708-2717). How It Was Picked names the box's
    /// budget as well (BoxRatePick). Then the other words that call the box
    /// a PC.</summary>
    static readonly Dictionary<string, string> s_boxWords = new(StringComparer.Ordinal)
    {
        ["Settings_PollingRateTooltip_Format"] = "The engine reads every device and updates the virtual controllers " +
            "this many times a second, from 60 to 10000. A higher rate uses more processor time. While a profile " +
            "with its own polling rate is active, that rate applies instead. This value returns when the profile deactivates.",
        ["Settings_PollingPickedTag"] = "Picked",
        ["Settings_PollingPickedAuto"] = "Picked automatically.",
        ["Settings_PollingPickedAutoOther_Format"] = "Picked automatically: {0}.",
        ["Settings_PollingPickedAgain"] = "Picked again.",
        ["Settings_PollingPickedAgainOther_Format"] = "Picked again: {0}.",
        ["Settings_PollingNoPick"] = "No level has been picked.",
        ["Settings_PollingPicking"] = "Timing PadForge\u2019s passes to pick its polling rate\u2026",
        ["Settings_PollingPickNow"] = "Pick now",
        ["Settings_PollingPickHow_Format"] = "PadForge timed {1} of its own passes: {2} microseconds each, the wake " +
            "included, on {0} logical processors. It picks the fastest level up to {3} at which these passes take at " +
            "most {4} of the whole processor, half of one core.",
        ["Settings_PollingPickHow_One_Format"] = "PadForge timed {1} of its own passes: {2} microseconds each, the " +
            "wake included, on {0} logical processor. It picks the fastest level up to {3} at which these passes take " +
            "at most {4} of the whole processor, half of one core.",
        ["Settings_PollingPickAtStart"] = "PadForge times its passes when the engine starts.",
        ["Settings_PollingPickNoneFits"] = "Even the slowest level takes more, so it picks the slowest.",
        // The other words that call the box this PC: Game
        // Telemetry's hint, footer and forward port (Strings.resx 469, 6227,
        // 6222 at bb59658c8), the Motion Server's hint (470), the Web Controller's first
        // step (503), This PC Only and its hint (1045-1046), Remote Link's
        // footer, consent warning, identity, code, shares and assignment
        // (1054, 1066, 4443, 4462, 4477, 4498, 5517, 5520, 5728, 5740, 5745),
        // the recording review's lead and scrub lines and the refused
        // recording (1344, 1388, 1395, 1400-1401) and Pick Sound's subtitle
        // (4540). The box is this device. The forward goes back to the PC the
        // packets come from (lines.json GameTelemetryDevice.cs), and the box
        // cannot read the memory Assetto Corsa and ACC share on their own PC.
        // The Motion Server's hint keeps 127.0.0.1, which the page swaps for
        // the address it was opened at (pages/extras.js).
        ["Extras_StatusHint_GameTelemetry"] = "Turn on telemetry output in the game and point it at this device and port.",
        ["Dashboard_GameTelemetryFooter"] = "Turn on telemetry output in each game and point it at this device and port. F1, the Codemasters games " +
            "and EA SPORTS WRC use 20777 unless changed, and Project CARS 2 and Automobilista 2 always use 5606. " +
            "Assetto Corsa, ACC and the truck simulators give their data only to programs on the PC they run on, " +
            "so it does not get here.",
        ["Dashboard_GameTelemetryGame_Tooltip"] = "Auto-Detect tells the game from its packets.",
        ["Dashboard_GameTelemetryForwardPort_Tooltip"] = "Copies every packet to this port on the PC that sends it, so another program such as SimHub keeps " +
            "receiving it. 0 forwards nothing.",
        ["Extras_StatusHint_MotionServer"] = "In an emulator, add a motion source at 127.0.0.1 and this port.",
        // The box draws the overlays on its own display, where PadForge draws
        // them on the desktop or through RivaTuner Statistics Server.
        ["Extras_Overlays_OutputNote"] = "The overlays show on the display connected to this device, over PadForge\u2019s pages and over " +
            "a PC\u2019s picture. RivaTuner Statistics Server draws inside a game on a PC, so it is not an output here.",
        // PadForge's sentence also names its note that a device watches this
        // PC. Nobody watches a box.
        ["Extras_Overlays_DurationNote"] = "How long the profile, controller and device overlays stay. A disconnect stays twice as long, " +
            "and the Shift Layer Flyout stays as long as its layer sets.",
        ["Box_Overlays_NoDisplay"] = "PadForge is not on a display now, so no overlay shows.",
        ["Extras_WebController_Step1"] = "Put the phone on the same network as this device.",
        // A second sentence of the line over a PC's picture that says whether
        // keyboard and mouse control that PC.
        ["Box_Screen_Note_Menu"] = "Press Esc for the menu.",
        // The Magnifier enlarges a PC's picture on the box's own display. The
        // box is not told where the PC's pointer stands.
        ["Extras_Magnifier_Footer"] = "The magnifier shows over a PC\u2019s picture on this device\u2019s own display. A macro can show or " +
            "hide it, or show it only while held.",
        ["Box_Magnifier_Pointer"] = "This device does not know where the PC\u2019s pointer is, so Pointer is the display\u2019s center.",
        // The Touchpad Overlay and the Touch Controller are drawn on the box's
        // own display, over a PC's picture, for fingers. PadForge's words speak
        // of a mouse at that screen, of its primary display and of a game's
        // window.
        ["Extras_TouchpadOverlay_DragHint"] = "Drag it with three fingers to move it, or by its lower right corner to size it.",
        ["Extras_TouchController_NoPads"] = "No pads yet. New Pad makes one from a starter and opens Arrange.",
        ["Extras_TouchController_PrimaryDisplay"] = "this device\u2019s display",
        ["Extras_TouchController_Footer"] = "The pad shows over a PC\u2019s picture on this device\u2019s own display.",
        // The Bass Shakers line with System Default picked and no output to be it.
        ["Box_NoSoundOutput"] = "This device has no sound output. Connect a display with speakers or a USB sound adapter.",
        ["Box_WaitsForPicture"] = "Shows once a PC\u2019s picture is on this device\u2019s own display.",
        ["Box_NoTouchScreen"] = "This shows on a touch screen connected to this device by HDMI and USB, while Use a Display is on.",
        ["Dashboard_WebPlainLocalOnly"] = "This Device Only",
        ["Dashboard_WebPlainLocalOnlyHint"] = "For a tunnel or reverse proxy on this device. Other devices cannot open the plain address.",
        ["Dashboard_RemoteLinkFooter"] = "A paired device can drive this one\u2019s gamepad output, and unless you limit it, its keyboard, mouse, " +
            "and macros too.",
        ["RemoteLink_ConsentWarning"] = "A paired device can drive this one\u2019s gamepad output, and unless you limit it, its keyboard, mouse, " +
            "and macros too.",
        ["RemoteLink_IdentityDescription"] = "How this device\u2019s pairing identity is stored. Choose a portable mode to carry your pairings on a " +
            "thumb drive between machines.",
        ["RemoteLink_IdentityModeSecure"] = "Secure: This Device Only",
        ["RemoteLink_IdentityHintSecure"] = "Locked to this device. Can\u2019t be moved to another machine.",
        ["RemoteLink_PasswordSetPrompt"] = "The password protects this device\u2019s pairing identity.",
        ["Dashboard_RemoteLinkMyCode"] = "This Device\u2019s Code",
        ["RemoteLink_SharedFromThisPc"] = "Shared from This Device",
        ["RemoteLink_AssignmentPermissionDescription"] = "Lets this peer assign its shared devices to the existing virtual controllers here. Turning this off " +
            "preserves existing assignments.",
        ["RemoteLink_AssignmentDenied"] = "On the other device, allow remote assignment changes for this one under Remote Link.",
        ["RemoteLink_NatNoPublic"] = "Couldn\u2019t find this device\u2019s public address (the network may block the needed traffic). Direct " +
            "connections won\u2019t work here. Use a VPN, or Connect by Address on the same network.",
        ["Review_Lead"] = "Read what you will share. Turn off a part to leave it out, then save. Nothing leaves this device unless " +
            "you post it.",
        ["Review_Scrub_Format"] = "Scrub check: PadForge replaced {0} of {1}. None of this device\u2019s names, serials or addresses is in " +
            "the parts you keep.",
        ["Review_Scrub_Found_Format"] = "Scrub check: {0} of this device\u2019s own values are still in the parts you keep. Turn those parts off " +
            "or delete the recording. Save stays off until then.",
        ["Review_Scrub_FoundOne"] = "Scrub check: one of this device\u2019s own values is still in the parts you keep. Turn those parts off " +
            "or delete the recording. Save stays off until then.",
        ["Settings_RecordProblem_Refused"] = "Recording did not start. A check found a private value of this device that would not be kept out of the " +
            "file.",
        // Replay's note on the Plugins page (Strings.resx 744), whose devices
        // are on the box itself.
        ["Plugins_Replay_Note"] = "Plays a problem recording back as the devices that made it, with the timing they had. They are " +
            "new devices, mapped as you or a profile map them.",
        ["PickSound_Subtitle"] = "The sound plays through the controller\u2019s speaker, or the device\u2019s when it has none.",
        // A game look with no picture (Strings.resx 3970).
        ["Profile_GameLook_NoPicture"] = "The game\u2019s picture is not on this device.",
        // Remote Link's description, tile, pairing button, steps and title
        // (Strings.resx 1052, 449, 515, 517, 1060 at bb59658c8) and its refusal of an
        // assignment call the device it links to another PC. Twitch
        // Chat's note (6255) names This PC Only, and OBS on a PC cannot open
        // the plain address while it is on (WebControllerAccess.cs 95). The
        // note a reWASD import gives a pad sent through an adapter (6516)
        // passes the seam too (ImportConfigDialog.xaml.cs 175).
        ["Dashboard_TwitchChatDisplayOff"] = "The picture needs the Web Controller and its plain HTTP address. Turn on Also Serve Plain HTTP on the " +
            "Web Controller page, under More. For OBS on a PC, leave This Device Only off.",
        ["Dashboard_RemoteLinkDescription"] = "Drive the virtual controllers on another device. After a one-time pairing, a trusted device " +
            "reconnects automatically.",
        ["Extras_Tile_RemoteLink"] = "Drive the virtual controllers on another device.",
        ["Extras_RemoteLink_PairAnother"] = "Pair Another Device",
        ["Extras_RemoteLink_PairHowTo"] = "Turn Remote Link on in PadForge on the other device. It shows here, and you compare a short code " +
            "on both screens.",
        ["RemoteLink_PairTitle"] = "Pair with Another Device?",
        ["Import_Tr_RemoteTarget"] = "reWASD sent this controller to another device through an adapter. PadForge uses it on " +
            "this device, and Remote Link sends it to another device running PadForge.",
        // Remote Link's other words for the device it pairs with (Strings.resx
        // 571, 573, 1124-1125, 4838, 6117, 6131, 6134, 6140 and 6143). It is a
        // PC or another box, so all of its words leave open which. The list
        // of paired devices has another title on a PC, so the refusal of an
        // assignment names the Remote Link page alone.
        ["Extras_RemoteLink_NoPaired"] = "No paired devices.",
        ["Extras_RemoteLink_NoNearby"] = "No unpaired devices nearby.",
        ["RemoteLink_PairedPeers"] = "Paired Devices",
        ["RemoteLink_PairedPeersDescription"] = "Devices you have paired with for Remote Link. Revoke one to stop it connecting. It would " +
            "have to pair again.",
        ["RemoteLink_DefaultPeerName"] = "Paired Device",
        ["RemoteLink_AssignmentDescription"] = "Pick a device, then the controllers on the paired device it should drive.",
        ["RemoteLink_AssignmentStale"] = "Settings changed on the other device. Review the assignments and try again.",
        ["RemoteLink_AssignmentTimeout"] = "The other device did not answer. Refresh to check whether the change was applied. Both devices " +
            "need a version that supports remote assignments.",
        ["RemoteLink_AssignmentNoSlots"] = "Create a virtual controller on the other device, then refresh.",
        ["RemoteLink_AssignmentBusy"] = "Waiting for the other device\u2026",
        // The note a reWASD import gives a key the file maps without an
        // unmap (Strings.resx, Import_Tr_MappedKeyHeldBack). It names Consume
        // Mapped Inputs, which the box has no use for (ImportNotes.cs).
        ["Import_Tr_MappedKeyHeldBack"] = "In reWASD, {0} still reaches Windows because the file maps it without an unmap. This device " +
            "sends only what it is mapped to.",
        // The Pair dialog's words that call the machine this PC: the Wii's
        // second step, the Move's and the DualShock 3's paragraph, and the
        // steps that read and write the radio (Strings.resx 4616, 4661,
        // 4663, 6044 and 6046 at bb59658c8). They name the box this device, as the
        // entries above do. So does the DJI family's paragraph (4655).
        ["WiiPair_Step2"] = "Keep the remote near this device while its lights blink.",
        ["MovePair_Instructions"] = "Connect the PlayStation Move or Navigation controller with a USB cable, then click Pair. PadForge writes this " +
            "device into the controller, saves the Move\u2019s motion calibration, and registers it. When it finishes, unplug the controller " +
            "and press its PS button to connect over Bluetooth.",
        ["Ds3Pair_Instructions"] = "Connect the DualShock 3 with a USB cable, then click Pair. PadForge writes this device into the controller " +
            "and registers it. When it finishes, unplug the controller and press the PS button to connect over Bluetooth.",
        // The serial family's paragraph, which names Windows (Strings.resx
        // 5011).
        ["SerialPair_Instructions"] = "This device cannot tell which controller is on a COM port. Pick the port and the controller, then add " +
            "it. PadForge opens that port from then on.",
        // The DJI family's, which names this PC (Strings.resx, DjiPair_Instructions).
        ["DjiPair_Instructions"] = "Put the remote and this device on the same network, then add the remote\u2019s IPv4 address. The remote " +
            "serves its sticks on port 40007 only on firmware from before DJI closed that port.",
        // What the two families say where BlueZ refuses the controllers
        // over Bluetooth (PairDevice.cs, PickFamily).
        ["Box_Pair_Ds3_Cable"] = "This device cannot connect a DualShock 3 over Bluetooth yet. The controller works on its USB cable.",
        ["Box_Pair_Move_Cable"] = "This device cannot connect a PlayStation Move or Navigation controller over Bluetooth yet.",
        ["Ds3Pair_Step_Radio"] = "Reading this device\u2019s Bluetooth radio\u2026",
        ["Ds3Pair_Step_Write"] = "Writing this device\u2019s Bluetooth address into the controller\u2026",
        // Drive Keyboard Screens' label and switch (Strings.resx 6014 and
        // 6016 at bb59658c8), the G19's line while its screen does not open (6040), the
        // dialog's hints for Off and Chosen Picture (6079 and 6085) and Show
        // Keyboard Screen's hint (6104). The box draws the screens itself,
        // over HID and through libusb, so these leave out what only runs on
        // Windows: Logitech Gaming Software, WinUSB, Arx Control and the
        // S.T.R.I.K.E. 7's library. Off's hint is the Screen Overlay's (6438),
        // said of the screen.
        ["Settings_KeyboardScreens_Desc"] = "Draws on the screens built into Logitech\u2019s GamePanel keyboards: the profile, a clock, " +
            "play time, a stopwatch, a picture, or a DualShock 4 or DualSense lightbar\u2019s color. Each screen gets its own row " +
            "on the Devices page, where you set what it shows. The keys beside a screen are its row\u2019s buttons.",
        ["Settings_KeyboardScreensTooltip"] = "Draws on the Logitech G15, G15 v2, G510, G13, Z-10, GamePanel, and G19 screens. PadForge " +
            "writes the monochrome screens over HID and the G19\u2019s over USB. Turning this off lets go of the G19\u2019s screen.",
        ["KeyboardScreens_Status_G19Preparing"] = "opening the G19\u2019s screen",
        ["KeyboardScreen_Hint_Off"] = "The screen shows nothing.",
        ["KeyboardScreen_Hint_Picture"] = "The screen shows a picture you choose, at its own size. A picture larger than the screen " +
            "shows a window of the screen\u2019s size, which the Pan Keyboard Screen Picture macro moves.",
        ["MacroAction_ShowKeyboardScreen_Hint"] = "Pictures are fitted to the screen: 160 by 43 black and white pixels on a monochrome " +
            "screen, and 320 by 240 on the G19\u2019s. A Screen Overlay keeps each picture\u2019s own shape, up to 800 pixels on its " +
            "longer side. A tenth of a second is the shortest frame time. A repeat count of 0 keeps playing until another Show " +
            "Keyboard Screen or Keyboard Screen Mode macro.",
        // The Crosshair and the Screen Overlay, which PadForge draws over the
        // windows of its PC and the box on its own display. A crosshair stands
        // over a PC's picture there. On Windows a mouse moves and sizes an
        // overlay and pans its picture. The box's display has no mouse, so the
        // page draws the display and moves an overlay there
        // (pages/extras-onscreen.js).
        ["Extras_Tile_ScreenOverlay"] = "A picture, timer or clock on this device\u2019s own display.",
        ["Dashboard_ScreenOverlayDescription"] = "A picture, a timer, the time or a lightbar\u2019s color on this device\u2019s own " +
            "display, with no keyboard screen needed.",
        ["Extras_ScreenOverlay_Footer"] = "In the drawing of the display on this page, drag an overlay to move it and its corner to size " +
            "it. While this page is open, each overlay shows its outline. A macro can show or hide an overlay by its number.",
        ["KeyboardScreen_Hint_Picture_Overlay"] = "The overlay shows a picture you choose, scaled to fill its window with its " +
            "proportions kept. Above 100 percent zoom it shows part of the picture, for a map. The Pan Keyboard Screen " +
            "Picture macro moves that part.",
        ["Extras_Crosshair_Description"] = "Crosshairs over a PC\u2019s picture on this device\u2019s own display: a cross, a circle, a dot or " +
            "a picture of your own.",
        ["Extras_Crosshair_Footer"] = "Crosshairs show at the center of the PC\u2019s picture. While this page is open, they also show " +
            "without a PC\u2019s picture. A macro can show or hide a crosshair by its number.",
        ["Box_Display_Own"] = "This device\u2019s own display",
        // The Novint Falcon card (Strings.resx 6519-6523, 6527, 6529, 6533,
        // 6534, 6540, 6549 and 6551). The box loads libdhd.so from Force Dimension's SDK for
        // Linux on aarch64, which the user downloads and chooses on the card
        // (PageRoot.Falcon.cs), where PadForge finds the dhd64.dll the SDK
        // installed on the PC. A Falcon needs no driver on the box
        // (shims/BoxForceDimension.cs), so the line of a Falcon that did not
        // open leaves the driver out. FalconJoyForce and Force Dimension's
        // tools for Windows do not run here.
        ["Settings_Falcon_Desc"] = "Plays games with a Novint Falcon through Force Dimension\u2019s SDK, which you download from Force " +
            "Dimension and choose here. The handle is a stick, the grip\u2019s four buttons are buttons, and PadForge puts the game\u2019s " +
            "rumble and effects on the handle as force. The Novint Falcon card under each controller\u2019s Rumble & Haptics sets how " +
            "the Falcon feels.",
        ["Settings_FalconTooltip"] = "Opens each Falcon through Force Dimension\u2019s library. An open Falcon belongs to PadForge alone, so " +
            "no other program on this device can open it while this is on. Off, PadForge closes every Falcon.",
        ["Falcon_Status_PickNotLoaded"] = "The library you chose did not load, so PadForge uses the copy above.",
        ["Falcon_Status_Arm64"] = "That library is for another kind of computer. Choose Force Dimension\u2019s SDK for Linux on aarch64.",
        ["Falcon_Status_LoadFailed"] = "Found Force Dimension\u2019s library and could not load it.",
        ["Falcon_Status_NotLibrary"] = "That file is not the Force Dimension library PadForge expects. Choose Force Dimension\u2019s SDK for " +
            "Linux on aarch64.",
        ["Falcon_Status_NoSdk"] = "No Force Dimension library on this device. Get the SDK for Linux on aarch64 from Force Dimension\u2019s " +
            "download page, then choose the file you downloaded.",
        ["Falcon_Status_InUse"] = "A Falcon is open in another program on this device. Close it there.",
        ["Falcon_Status_OwnDriverNotOpen_Format"] = "A Falcon is plugged in, and Force Dimension\u2019s library could not open it: {0}. Check " +
            "its power and its USB cable.",
        ["Falcon_PickLibrary"] = "Choose the SDK\u2026",
        ["Falcon_PickLibrary_Tooltip"] = "Takes Force Dimension\u2019s SDK for Linux on aarch64 as you downloaded it, or the libdhd.so in it. " +
            "PadForge loads this copy in place of any other. A Falcon open on another copy closes and opens again on this one.",
        // Automation's words that call the box this PC, and the ones that make
        // it another PC (Strings.resx, Net_, Answer_, Automation_Ask_ and
        // Extras_Automation_). An assistant on a PC reaches the box over the
        // network. In the place of a Windows Firewall rule the door takes calls
        // from private networks alone (shims/BoxDoor.cs), and what a
        // controller sends as keys goes to the computer it is plugged into.
        // The Scripts card has no Install on the box (PageRoot.Automation.cs).
        ["Net_Reach_Hint"] = "An assistant on a PC on this network reaches PadForge with a key you make here, with no tunnel " +
            "program or outside account. Turning this on asks you first.",
        ["Net_Reach_Ask_Body"] = "PadForge\u2019s helper runs with the same rights as PadForge and listens on this device\u2019s network " +
            "addresses. PadForge answers private networks only. An assistant on a PC gets in only with a key you make here. " +
            "Calls and their key cross the network unencrypted.",
        ["Net_Note_Rule"] = "Calls and their key cross this network unencrypted. PadForge answers private networks only on this port.",
        ["Net_Port_NoReservation_Format"] = "Linux refused port {0} to PadForge\u2019s helper. Change the port, or turn this off and on.",
        ["Net_NoAddress"] = "This device has no address on a private network now.",
        ["Net_Add_Subtitle"] = "Name the PC or its assistant, and pick what it may do. PadForge makes its key next.",
        ["Net_Key_RunHint"] = "Run it in a terminal on the PC.",
        ["Answer_Hint"] = "Answer PadForge\u2019s questions from a phone or a PC while you are away.",
        ["Answer_NoPrivateAddress"] = "This device has no address on a private network.",
        ["Automation_Ask_SendsInput"] = "Makes PadForge send keys or mouse input to the computer.",
        ["Automation_Ask_KeyboardMouse"] = "Send keyboard and mouse input to the computer",
        ["Automation_Ask_Network"] = "Listens on the network, so other devices can reach this device.",
        // The box sees no window of the computer it is plugged into, so
        // ProgramInputGate holds every press a program feeds.
        ["Automation_Asked_Held"] = "Key and mouse output it feeds is held back, since PadForge cannot see the computer\u2019s windows",
        ["Extras_Automation_Scripts_Hint"] = "A script that loads PadForge\u2019s library reads devices and drives mappings at the level above.",
        // What a program may do at the first two levels, less what the box has
        // no part of (Strings.resx, Extras_Automation_LevelLine_): a window to
        // show or hide, an end of PadForge, a place shown on a screen and
        // windows that run as administrator. A library goes where the
        // browser puts it.
        ["Extras_Automation_LevelLine_Commands"] = "Programs can switch profiles and release them, start and stop the engine, turn " +
            "virtual controllers on and off, ask what is running, save a diagnostics snapshot, and start, stop and mark a " +
            "problem recording.",
        ["Extras_Automation_LevelLine_Read"] = "Everything at Commands, and programs can see devices, virtual controllers, mappings, " +
            "profiles and settings, and follow the inputs of every device as they happen. A program at Read sees every key " +
            "pressed on every device.",
        ["Extras_Automation_LibraryHint"] = "One file for AutoHotkey v2, Python or PowerShell. Your browser saves it.",
        ["Extras_Automation_NoAssistants"] = "This device runs no assistant program. An assistant on a PC reaches PadForge with a key, under " +
            "Reach PadForge From This Network.",
        ["Falcon_OpenDownload_Tooltip"] = "Opens Force Dimension\u2019s SDK download page in your browser. This device needs the SDK for Linux " +
            "on aarch64. PadForge loads the copy you choose and ships none of it.",
        // The Controller Screen's words for an Apex 4 that name WinUSB: its
        // note, the question before the send, the step that takes the pad and
        // the end for a pad it could not take (Strings.resx 1695, 1696, 1700
        // and 1716 at b09a9a31c). The box takes the pad from Linux's Xbox driver and moves
        // it to no other (shims/BoxApex4.cs).
        ["FlydigiScreen_Note_Apex4"] = "Connect the controller by cable. For the send, PadForge switches it to Xbox mode and takes it from " +
            "Linux\u2019s Xbox driver, then puts both back.",
        ["FlydigiScreen_Apex4Confirm"] = "PadForge will switch the controller to Xbox mode, take it from Linux\u2019s Xbox driver for the send, then " +
            "give it back and switch it back to DInput mode. Unplug every other Xbox 360 controller first. Send now?",
        ["FlydigiScreen_Step_Binding"] = "Taking the controller from Linux\u2026",
        ["FlydigiScreen_Fail_BindFailed"] = "Linux did not let PadForge take the controller, so nothing was sent.",
        // The words of what only the box has: the Wi-Fi
        // setup view and the first visit's view (web/setup.html and
        // web/first-visit.html), the page server's two refusals
        // (PageServer.cs, Refusal), the questions a Bluetooth device raises
        // (BoxBluetooth.cs) and the Xbox 360 layout pick
        // (Xbox360Layout.cs). PadForge's tables have none of these keys, so
        // a language whose file leaves one out reads it in English
        // (BoxWord). Password, Connect, Copy Address and Access Code in the
        // two views are PadForge's own (PageLanguage.cs).
        ["Box_SetUp_Title"] = "Set Up Wi-Fi",
        ["Box_SetUp_Lead"] = "Choose the network PadForge joins.",
        ["Box_SetUp_None"] = "No Wi-Fi networks found. Move the device PadForge runs on closer to your router " +
            "and restart it.",
        ["Box_SetUp_ShowPassword"] = "Show password",
        ["Box_SetUp_HidePassword"] = "Hide password",
        ["Box_SetUp_JoinFailed_Format"] = "PadForge could not join {0}. Check the password and try again.",
        ["Box_SetUp_SaveFailed_Format"] = "PadForge could not save {0}. Try again.",
        ["Box_SetUp_PasswordLength"] = "A Wi-Fi password has 8 to 63 characters.",
        ["Box_SetUp_NetworkGone_Format"] = "PadForge no longer sees {0}. Reload this page.",
        ["Box_SetUp_Unsupported"] = "PadForge cannot join this kind of network.",
        ["Box_SetUp_Busy"] = "PadForge is busy. Try again in a moment.",
        ["Box_SetUp_NoAnswer"] = "PadForge did not answer. Reload this page.",
        ["Box_SetUp_Joining_Format"] = "PadForge is joining {0}. Put this phone on {0}, then open this address.",
        ["Box_SetUp_ComesBack_Format"] = "If PadForge cannot join {0}, this network comes back, and this page " +
            "says why.",
        ["Box_SetUp_CodeElsewhere"] = "Find the access code in Settings in a browser that is already signed in, " +
            "or on a display connected to the device PadForge runs on.",
        ["Box_SetUp_CodeAfter_Format"] = "After PadForge joins, open {0} on that network. The page there shows " +
            "the access code.",
        // What the button Show the Access Code answers in the setup view and on
        // the page that asks for the code (AtBox.cs, web/at-box.js). The buttons
        // stand under it, with PadForge's own words Btn_View and Btn_Menu.
        ["Box_AtBox_Press"] = "Connect a controller by cable to the device PadForge runs on and press these buttons on it, " +
            "one after the other. On other controllers View and Menu are Create and Options, Minus and Plus, or Select and Start.",
        ["Box_FirstVisit_Lead"] = "PadForge\u2019s page opens only with this code, and the address below " +
            "includes it.",
        ["Box_FirstVisit_Open"] = "Open Page",
        ["Box_FirstVisit_Keep"] = "The code shows here until it first opens PadForge\u2019s page or a PC is paired. Keep the " +
            "address to open the page on another device.",
        ["Box_FirstVisit_NoCode"] = "PadForge did not hand over its code. Reload this page.",
        ["Box_NeedsCode"] = "This page opens only with its access code. Use the full address, code included.",
        ["Box_WrongAddress"] = "Open this page at PadForge\u2019s address on your network, or at its name ending " +
            "in .local.",
        ["Box_TooManyTries"] = "Too many tries. Wait a minute.",
        // Extras' Remote Play (PageRoot.RemotePlay.cs).
        ["Box_RemotePlay_Tile"] = "Watch and play a paired PC\u2019s games here or on this device\u2019s own display.",
        ["Box_RemotePlay_Description"] = "See and hear a paired PC and play its games, in this browser or on a display connected to this device.",
        ["Box_RemotePlay_LinkOff"] = "Remote Link is off, so no PC can be reached.",
        ["Box_RemotePlay_LinkDown"] = "Remote Link is turned on, but it is not running. The Remote Link page says why.",
        ["Box_RemotePlay_EngineStopped"] = "The engine is stopped, so no PC can be reached. Start it on the Home page.",
        ["Box_RemotePlay_NoPcs"] = "No PC is paired yet.",
        ["Box_RemotePlay_NoneReady"] = "No paired PC can be watched right now.",
        ["Box_RemotePlay_Ready_Format"] = "Ready to watch: {0}.",
        ["Box_RemotePlay_OpenRemoteLink"] = "Open Remote Link",
        ["Box_RemotePlay_PairedPcs"] = "Paired PCs",
        ["Box_RemotePlay_NotConnected"] = "This PC is not connected. Start PadForge there and check that Remote Link is on.",
        ["Box_RemotePlay_NeedsNewer"] = "Connected, but it needs PadForge 7 with Remote Play on.",
        ["Box_RemotePlay_Watch"] = "Watch",
        ["Box_RemotePlay_Watch_Tip"] = "Opens this PC\u2019s screen in a new tab.",
        ["Box_RemotePlay_ShowOnDisplay"] = "Show on Display",
        ["Box_RemotePlay_Show_Tip"] = "Shows this PC\u2019s screen on the display connected to this device.",
        ["Box_RemotePlay_Stop_Tip"] = "Stops showing this PC on the display connected to this device.",
        ["Box_RemotePlay_NoDecoder"] = "This device has no HEVC or H.264 decoder, so its display cannot show the screen of a PC.",
        ["Box_RemotePlay_ConnectTitle"] = "Connect a PC",
        ["Box_RemotePlay_Step1"] = "On the PC, open PadForge 7 and turn on Remote Link and Remote Play under Extras.",
        ["Box_RemotePlay_Step2"] = "Pair the PC with this device on the Remote Link page.",
        ["Box_RemotePlay_Step3"] = "Come back to this page and press Watch.",
        ["Box_RemotePlay_UseDisplay"] = "Use a Display",
        ["Box_RemotePlay_UseDisplay_Tip"] = "Shows PadForge and a paired PC\u2019s screen on a display connected to this device.",
        ["Box_RemotePlay_Display_Format"] = "{0}, {1} x {2}, {3} Hz",
        ["Box_RemotePlay_NoDisplay"] = "No display is connected.",
        ["Box_RemotePlay_DisplayOff"] = "While this is off, a desktop or another program can use the display.",
        ["Box_RemotePlay_DisplayTaken"] = "A desktop or another program is using the display. PadForge takes it when that program ends.",
        ["Box_RemotePlay_DisplayHint"] = "Set the screen edges, resolution and HDMI socket in PadForge\u2019s settings on the display.",
        // The pages of the box's own display (screen/ScreenPages.cs and the files
        // beside it). Where PadForge or another page of the box has the same words,
        // the display takes those. Each sentence is one text, since languages put
        // its parts in another order.
        // The first page.
        ["Box_Screen_First_Line"] = "Play a paired PC\u2019s games on this display.",
        ["Box_Screen_First_EngineStopped"] = "The engine is stopped, so no controller works. Open PadForge in a browser and start it " +
            "there.",
        ["Box_Screen_First_NoDecoder"] = "This device has no HEVC or H.264 decoder, so it cannot show the screen of a PC.",
        ["Box_Screen_First_LinkOff"] = "Remote Link is off, so no PC can be reached. Turn it on here, or in a browser under Extras.",
        ["Box_Screen_First_LinkOffBrowser"] = "Remote Link is off, so no PC can be reached. Open PadForge in a browser and turn it on " +
            "under Extras.",
        ["Box_Screen_First_NoPcs"] = "No paired PCs. Pair one here, or in a browser under Extras. Then you can play its games here.",
        ["Box_Screen_First_NoPcsBrowser"] = "No paired PCs. Open PadForge in a browser and pair one under Extras. Then you can " +
            "play its games here.",
        ["Box_Screen_First_OldPadForge"] = "Needs PadForge 7",
        ["Box_Screen_First_NoController"] = "No controller connected. Connect one with a cable or over Bluetooth.",
        ["Box_Screen_First_OneController"] = "1 controller connected",
        ["Box_Screen_First_Controllers_Format"] = "{0} controllers connected",
        ["Box_Screen_First_Scan"] = "Scan with a phone on the same network, or open the address on a PC.",
        ["Box_Screen_ShowCode"] = "Show the Access Code",
        ["Box_Screen_Code_Line_Format"] = "It opens PadForge in a browser. This display shows it for {0}.",
        // What a controller's buttons do, at the lower edge of a page.
        ["Box_Screen_Hint_Select"] = "Select",
        ["Box_Screen_Hint_Play"] = "Play",
        ["Box_Screen_Hint_Back"] = "Back",
        ["Box_Screen_Hint_Give"] = "Give the controllers back",
        ["Box_Screen_Hint_Take"] = "Hold both for a second to use the controllers here",
        ["Box_Screen_Hint_Menu"] = "Hold both for a second for the menu",
        ["Box_Screen_Hint_Move"] = "Move",
        ["Box_Screen_Hint_Next"] = "Next",
        // Asking a PC for its screen.
        ["Box_Screen_Ask_Connecting"] = "Connecting",
        ["Box_Screen_Ask_Searching_Format"] = "Looking for a direct connection to {0}.",
        ["Box_Screen_Ask_NoAnswerYet"] = "No Answer Yet",
        ["Box_Screen_Ask_NoAnswerYet_Line_Format"] = "{0} does not answer. This device keeps trying.",
        ["Box_Screen_Ask_Allow_Format"] = "Allow It on {0}",
        ["Box_Screen_Ask_Allow_Line_Format"] = "A card on the PC asks whether to show its screen here. It waits {0}.",
        ["Box_Screen_Ask_Starting"] = "Starting the Picture",
        ["Box_Screen_Ask_Held"] = "Waiting for Windows",
        ["Box_Screen_Ask_Held_Line_Format"] = "{0} shows a security prompt or its lock screen, and Windows keeps those private. The " +
            "picture comes back afterward.",
        ["Box_Screen_Ask_NoPath"] = "No Direct Connection",
        ["Box_Screen_Ask_NoPath_Line_Format"] = "{0} can only be reached through a relay, and that is too slow for a picture. This device " +
            "keeps looking for another way.",
        ["Box_Screen_Ask_Old"] = "PadForge 7 Is Needed",
        ["Box_Screen_Ask_Old_Line_Format"] = "{0} has an older PadForge, which cannot show its screen. Update it there.",
        ["Box_Screen_Ask_Reconnecting"] = "Reconnecting",
        ["Box_Screen_Ask_Reconnecting_Line_Format"] = "The connection to {0} dropped.",
        ["Box_Screen_ThePc"] = "the PC",
        // Why a picture is over.
        ["Box_Screen_End_Refused"] = "Not Allowed",
        ["Box_Screen_End_Refused_Line_Format"] = "The answer on {0} was Don\u2019t Allow.",
        ["Box_Screen_End_NoAnswer"] = "No Answer",
        ["Box_Screen_End_NoAnswer_Line_Format"] = "Nobody answered the card on {0}.",
        ["Box_Screen_End_Blocked_Line_Format"] = "{0} does not show its screen to this device. Its Remote Play page can change that.",
        ["Box_Screen_End_TooSoon"] = "Not Yet",
        ["Box_Screen_End_TooSoon_Line_Format"] = "{0} takes no new request from this device yet.",
        ["Box_Screen_End_NoPicture"] = "No Picture",
        ["Box_Screen_End_Unreachable_Line_Format"] = "The picture does not get here from {0}. Its firewall may hold it back, or this device is " +
            "on another network.",
        ["Box_Screen_End_NoScreen"] = "No Display",
        ["Box_Screen_End_NoScreen_Line_Format"] = "{0} has no display attached.",
        ["Box_Screen_End_Paused"] = "Remote Play Is Paused",
        ["Box_Screen_End_Paused_Later"] = "It is back later.",
        ["Box_Screen_End_Paused_Minute"] = "It is back in a minute.",
        ["Box_Screen_End_Paused_Minutes_Format"] = "It is back in {0} minutes.",
        ["Box_Screen_End_Paused_Hours_Format"] = "It is back in {0} hours.",
        ["Box_Screen_End_Full"] = "Four Devices Are Watching",
        ["Box_Screen_End_Full_Line_Format"] = "{0} shows its screen to four devices at most.",
        ["Box_Screen_End_Busy"] = "Other Devices Are Asking",
        ["Box_Screen_End_Busy_Line_Format"] = "Answer the cards on {0} first.",
        ["Box_Screen_End_Stopped"] = "Stopped on the PC",
        ["Box_Screen_End_Stopped_Line_Format"] = "PadForge on {0} ended the picture here.",
        ["Box_Screen_End_Lost"] = "Connection Lost",
        ["Box_Screen_End_Lost_Line_Format"] = "{0} did not come back.",
        ["Box_Screen_End_Replaced"] = "Playing on Another Page",
        ["Box_Screen_End_Replaced_Line_Format"] = "This device shows {0} on another page.",
        ["Box_Screen_End_Off"] = "Remote Play Is Off",
        ["Box_Screen_End_Off_Line_Format"] = "Turn it on in PadForge on {0}.",
        ["Box_Screen_End_NoDecoder_Line"] = "The video decoder of this device failed again and again. Restarting the device can help.",
        ["Box_Screen_End_NoHevc_Line_Format"] = "This device takes only HEVC video, and {0} could not encode it. Older graphics cards cannot. " +
            "On an N edition of Windows, install the Media Feature Pack.",
        ["Box_Screen_AskAgain"] = "Ask Again",
        ["Box_Screen_AskAgain_Wait_Format"] = "Ask Again in {0}",
        ["Box_Screen_TryAgain"] = "Try Again",
        ["Box_Screen_TryAgain_Wait_Format"] = "Try Again in {0}",
        ["Box_Screen_PlayAgain"] = "Play Again",
        ["Box_Screen_PlayHere"] = "Play Here",
        // The menu over a PC's picture, a narrow card.
        ["Box_Screen_Menu_Waiting"] = "Waiting for an answer",
        ["Box_Screen_Menu_Playing"] = "Playing",
        ["Box_Screen_Menu_Go"] = "Keep Playing",
        ["Box_Screen_Menu_Quality"] = "Quality",
        ["Box_Screen_Menu_Quality_Fastest"] = "Least Delay",
        ["Box_Screen_Menu_Quality_Balanced"] = "Balanced",
        ["Box_Screen_Menu_Quality_Best"] = "Best Picture",
        ["Box_Screen_Menu_Sound"] = "Sound",
        ["Box_Screen_Menu_Pointer"] = "Pointer Size",
        ["Box_Screen_Numbers_Format"] = "{0} fps    {1} ms    {2} Mbit/s    {3}% lost",
        ["Box_Screen_Numbers_NoDelay_Format"] = "{0} fps    {1} Mbit/s    {2}% lost",
        // Pairing with a PC.
        ["Box_Screen_Pair_Revoke_Format"] = "Revoke {0}?",
        ["Box_Screen_Pair_Revoke_Line"] = "It can no longer connect, and its games cannot be played here. To use it again, both " +
            "devices compare a code once more.",
        ["Box_Screen_Pair_Asking_Format"] = "Asking {0} to pair.",
        ["Box_Screen_Pair_Silent"] = "Check that PadForge runs there with Remote Link on, and that its firewall lets PadForge " +
            "through. Or press Pair there.",
        ["Box_Screen_Pair_NoAnswer_Format"] = "{0} did not answer. Check that PadForge runs there with Remote Link on, and that its " +
            "firewall lets PadForge through. Or press Pair there.",
        ["Box_Screen_Pair_Waiting_Format"] = "Waiting for {0}",
        ["Box_Screen_Pair_WaitingOther"] = "Waiting for the Other Device",
        ["Box_Screen_Pair_Waiting_Line"] = "Press Pair there too, but only if it shows the same code.",
        ["Box_Screen_Pair_LinkOff"] = "Remote Link Is Off",
        ["Box_Screen_Pair_LinkOff_Line"] = "Turn it on to pair with a PC on this network. Then you can play its games here with the " +
            "controllers connected here.",
        ["Box_Screen_Pair_TurnOn"] = "Turn On",
        ["Box_Screen_Pair_Turning"] = "Turning Remote Link On",
        ["Box_Screen_Pair_Locked"] = "Remote Link Is Locked",
        ["Box_Screen_Pair_Locked_Line"] = "Open PadForge in a browser and type the password there.",
        ["Box_Screen_Pair_NotStarted"] = "Remote Link Did Not Start",
        ["Box_Screen_Pair_Over_NoAnswer"] = "Nobody answered within two minutes, so nothing was paired.",
        ["Box_Screen_Pair_NoConnection"] = "No Connection",
        ["Box_Screen_Pair_NotPaired"] = "Not Paired",
        ["Box_Screen_Pair_NotPaired_Line"] = "Pairing needs a yes on both devices. One of them said no, or the other one is gone.",
        ["Box_Screen_Pair_Rejected_Line"] = "Nothing was paired. Two different codes mean that another device stands between the two. " +
            "Try again on a network you trust.",
        // Wi-Fi.
        ["Box_Screen_Wifi"] = "Wi-Fi",
        ["Box_Screen_Wifi_Another"] = "Choose Another Network",
        ["Box_Screen_Wifi_Joining"] = "Joining a Network",
        ["Box_Screen_Wifi_Joining_Format"] = "Joining {0}",
        ["Box_Screen_Wifi_Joining_Line"] = "This can take a minute.",
        ["Box_Screen_Wifi_Joined"] = "Connected",
        ["Box_Screen_Wifi_Joined_Line_Format"] = "PadForge is on {0}.",
        ["Box_Screen_Wifi_Other"] = "Other Network",
        ["Box_Screen_Wifi_Search"] = "Search Again",
        ["Box_Screen_Wifi_Searching"] = "Searching",
        ["Box_Screen_Wifi_Looking"] = "Looking for networks.",
        ["Box_Screen_Wifi_NoAnswer"] = "PadForge did not answer. Search again.",
        ["Box_Screen_Wifi_None"] = "No Wi-Fi networks found. Move this device closer to your router and search again.",
        ["Box_Screen_Wifi_Phone_Format"] = "A phone can do this too. Join {0} with it.",
        ["Box_Screen_Wifi_NotNow"] = "Not now",
        ["Box_Screen_Wifi_NameLine"] = "Name of the network",
        ["Box_Screen_Wifi_PasswordLine"] = "Password. Leave it empty for a network without one.",
        ["Box_Screen_Wifi_WrongPassword"] = "Wrong Password",
        ["Box_Screen_Wifi_WrongPassword_Line_Format"] = "{0} did not take the password. If it is the right one, move this device closer to the " +
            "router.",
        ["Box_Screen_Wifi_NotFound"] = "Network Not Found",
        ["Box_Screen_Wifi_NotFound_Name_Format"] = "PadForge does not see {0}. Check the name and try again.",
        ["Box_Screen_Wifi_NotFound_Line_Format"] = "PadForge no longer sees {0}.",
        ["Box_Screen_Wifi_NoAddress"] = "No Address",
        ["Box_Screen_Wifi_NoAddress_Line_Format"] = "PadForge reached {0} and got no address from it. Restart the router, or choose another " +
            "network.",
        ["Box_Screen_Wifi_Failed"] = "Could Not Join",
        ["Box_Screen_Wifi_Failed_Line_Format"] = "PadForge could not join {0}. Try again.",
        ["Box_Screen_Wifi_Failed_NoAnswer"] = "PadForge did not answer. Try again.",
        // The display's settings.
        ["Box_Screen_Set_Edges"] = "Screen Edges",
        ["Box_Screen_Set_Edges_Moved"] = "Moved In",
        ["Box_Screen_Set_Edges_First_Format"] = "Move the top left corner in until you see both of its lines. Left {0}, top {1}.",
        ["Box_Screen_Set_Edges_Second_Format"] = "Now move the bottom right corner in the same way. Right {0}, bottom {1}.",
        ["Box_Screen_Set_Resolution"] = "Resolution",
        ["Box_Screen_Set_Resolution_Line"] = "Left and right pick how many pictures a second.",
        ["Box_Screen_Set_Automatic"] = "Automatic",
        ["Box_Screen_Set_Socket_Format"] = "Switch to {0}",
        ["Box_Screen_Set_On_Format"] = "{0} at {1}",
        ["Box_Screen_Set_Keys"] = "Keyboard and Mouse",
        ["Box_Screen_Set_Numbers"] = "Numbers over a Picture",
        ["Box_Screen_Set_Off"] = "Turn This Display Off",
        ["Box_Screen_Set_Off_Title"] = "Turn This Display Off?",
        ["Box_Screen_Set_Off_Line"] = "This device then shows nothing on a display, and a desktop or another program can use it. " +
            "To turn it on again, open PadForge in a browser and turn on Use a Display under Extras, Remote Play.",
        ["Box_Screen_Set_Off_Yes"] = "Turn Off",
        ["Box_Screen_Set_Changing"] = "Changing the Display",
        ["Box_Screen_Set_Refused"] = "The Display Did Not Take It",
        ["Box_Screen_Set_Refused_Mode_Format"] = "It does not show {0}. The previous resolution is back.",
        ["Box_Screen_Set_Refused_Socket_Format"] = "The display at {0} did not turn on.",
        ["Box_Screen_Set_Keep_Mode"] = "Keep This Resolution?",
        ["Box_Screen_Set_Keep_Mode_Second_Format"] = "{0}. The previous one comes back in 1 second.",
        ["Box_Screen_Set_Keep_Mode_Seconds_Format"] = "{0}. The previous one comes back in {1} seconds.",
        ["Box_Screen_Set_Keep_Socket"] = "Use This Display?",
        ["Box_Screen_Set_Keep_Socket_Second_Format"] = "This device goes back to the display at {0} in 1 second.",
        ["Box_Screen_Set_Keep_Socket_Seconds_Format"] = "This device goes back to the display at {0} in {1} seconds.",
        ["Box_Screen_Set_GoBack"] = "Go Back",
        ["Box_Screen_Set_Keep"] = "Keep It",
        // The line over a picture. {1} is PadForge's Extras_RemotePlay_Control.
        ["Box_Screen_Note_Controls_Format"] = "Your keyboard and mouse control {0}. Press Ctrl+Alt+Shift+Z to stop.",
        ["Box_Screen_Note_Stopped_Format"] = "Your keyboard and mouse no longer control {0}. Press Ctrl+Alt+Shift+Z to start again.",
        ["Box_Screen_Note_Touch_Format"] = "To use touch here, open PadForge on {0} and turn on {1} on its Remote Play page.",
        ["Box_Screen_Note_Keys_Format"] = "To use the keyboard and mouse here, open PadForge on {0} and turn on {1} on its Remote Play page.",
        // Pairing a Bluetooth controller and a device's questions (BoxBluetooth.cs).
        ["Box_Bluetooth_Family"] = "Bluetooth Controller",
        ["Box_Bluetooth_Title"] = "Pair a Bluetooth Controller",
        ["Box_Bluetooth_Instructions"] = "Put the controller in pairing mode. Once it shows under Found Controllers, " +
            "pick it and press Pair.",
        ["Box_Bluetooth_Searching"] = "Looking for controllers.",
        ["Box_Bluetooth_NothingYet"] = "No controllers found yet. Make sure the controller is in pairing mode.",
        ["Box_Bluetooth_Pairing_Format"] = "Pairing {0}\u2026",
        ["Box_Bluetooth_Connecting_Format"] = "Connecting {0}\u2026",
        ["Box_Bluetooth_Failed_Format"] = "{0} did not pair. Put it in pairing mode again and press Pair.",
        ["Box_Bluetooth_NotConnected_Format"] = "Paired {0}, but it did not connect. Turn it off and on again to " +
            "connect it.",
        ["Box_Bluetooth_PairedHead"] = "Paired Controllers",
        ["Box_Bluetooth_Confirm_Format"] = "Pair with {0}?",
        ["Box_Bluetooth_ConfirmLine"] = "Check that the device shows the same code.",
        ["Box_Bluetooth_Pin_Format"] = "Type the PIN for {0}",
        ["Box_Bluetooth_PinLine"] = "Its manual gives the PIN. Many use 0000.",
        ["Box_Bluetooth_Passkey_Format"] = "Type the code {0} shows",
        ["Box_Bluetooth_Show_Format"] = "Type this code on {0}",
        ["Box_Bluetooth_ShowLine"] = "Type it on the device, then press Enter there.",
        ["Box_Bluetooth_PairAsk_Format"] = "Let {0} pair with this device?",
        ["Box_Bluetooth_ConnectAsk_Format"] = "Let {0} connect to this device?",
        // The line over the editor of a slot's macros and menus while the box's
        // USB port has no room for its own keyboard and mouse (shims/BoxInput.cs).
        // The first is PadForge's own sentence on motion (Strings.resx 6986)
        // said of keys, text and mouse input.
        ["Box_KeysHeld_Xbox"] = "An Xbox virtual controller keeps keys, text and mouse input from the computer. Pick a PlayStation or " +
            "Nintendo controller type to send them.",
        ["Box_KeysHeld_NoRoom"] = "The virtual controllers leave no room for keys, text and mouse input. Pick another preset or turn a " +
            "virtual controller off to send them.",
        // The same with the change of preset that makes room: a controller's
        // name, as "Virtual Controller 1", and the preset's (CableRoom.cs).
        ["Box_KeysHeld_Fits_Format"] = "The virtual controllers leave no room for keys, text and mouse input. Set {0} to {1} to send them.",
        // The line at the head of a controller's page and under PadForge's
        // message while the box's one USB cable to the computer has no room for
        // the controller beside the others (CableRoom.cs). The preset's name
        // stands alone or after its controller type, as "PlayStation,
        // DualShock 4 v2".
        ["Box_CableRoom_None"] = "This controller cannot share the USB cable with the others. Turn one of them off to use it.",
        ["Box_CableRoom_Own_Format"] = "This controller cannot share the USB cable with the others. It can once it is set to {0}.",
        ["Box_CableRoom_Other_Format"] = "This controller cannot share the USB cable with the others. It can once {0} is set to {1}.",
        // The line under New Code in Settings' Access Code card, which only the
        // box has (PageServer.cs, NewCode).
        ["Box_NewCode_Hint"] = "A new code signs every other browser out.",
        ["Box_KeyboardLayout"] = "Keyboard Layout",
        ["Box_KeyboardLayout_Desc"] = "Choose the layout the connected computer uses, so that mapped keys " +
            "and macro text come out right.",
        ["Box_Layout"] = "Layout",
        ["Box_Layout_Alone"] = "Gamepad interface alone",
        ["Box_Layout_Four"] = "Four interfaces, as a retail pad",
        // Gun Calibration (Strings.resx 2047, 2049 and 2050). PadForge puts
        // its targets on every screen of the PC. The page puts them on the
        // screen it is shown on (GunCalibration.cs), and the page may be read
        // later on another screen than the one the gun was calibrated on.
        ["Devices_GunCalibrateTooltip"] = "Turns this screen white and shows four targets in turn. Aim the gun at each target on its " +
            "CRT and pull the trigger. The gun has to be connected to this device.",
        ["Devices_WiiAimCalibrated"] = "Calibrated to a screen.",
        ["Devices_WiiCalibrateTooltip"] = "Shows four targets on this screen in turn. From where you play, point the Wii Remote at each " +
            "target and press B. The remote has to be connected to this device.",
        // Get Profiles' fault line and the line for a config Steam lists no
        // file for (Strings.resx 5363 and 5365). The box has no Steam folder
        // that a subscription could fill.
        ["Workshop_ErrorBody"] = "Couldn\u2019t reach Steam. Check your connection. Profiles you\u2019ve already imported keep " +
            "working: they live on this device.",
        ["Workshop_LegacyBody"] = "Steam lists no file to download for this config.",
        // The line under Save and Post in Read Your Recording (Strings.resx,
        // Review_SaveAndPost_Line). PadForge shows the zip in Explorer. The
        // box hands it to the browser, which downloads it.
        ["Review_SaveAndPost_Line"] = "Save and Post downloads the zip, copies the summary and opens PadForge\u2019s page " +
            "where reports go. Paste the summary there and drop the file on it.",
        // The tooltips of a Keyboard + Mouse slot's two device pickers
        // (Strings.resx 6047-6052). PadForge's compare a model with Windows
        // input. On the box nothing picked is a model too, the plain one of
        // KbmDefaults.cs.
        ["Pad_Kbm_Device_Keyboard_Tooltip"] = "PadForge types each key on a virtual keyboard, which the computer sees as the model you " +
            "pick here. Default is a plain keyboard. The mapping table hides the keys the model cannot send.",
        ["Pad_Kbm_Device_Mouse_Tooltip"] = "PadForge moves the pointer with a virtual mouse, which the computer sees as the model you " +
            "pick here. Default is a plain mouse. The mapping table hides the buttons and wheels the model does not have.",
        // The Lighting card's Keep the Game's Color (Strings.resx 2129 at ab78779f0), without
        // the two sentences on Until the Game Closes, which the box leaves out
        // of the list (PageRoot.cs, GameColorHoldRoot).
        ["Pad_Lighting_GameColorHold_Tooltip"] = "How long this device keeps the lighting a game set, counted from the game\u2019s " +
            "last output of any kind, rumble included. Then the player color returns.",
        // About's Overview and License. The box makes no VR controller, since
        // PadForge's VR output needs SteamVR on the PC it runs on. Linux, by
        // way of evdev and ALSA, has the place of Raw Input and Windows MIDI
        // Services, and the pages have the place of WPF. HidHide and OpenXInput
        // do not come with the box. HelixToolkit's lights and meshes do, in the
        // page's 3D picture (web/viewer3d.js).
        ["About_Description"] = "PadForge makes any input look like any controller. Gamepads, joysticks, wheels, keyboards, mice, touch " +
            "screens, MIDI devices and phones drive virtual controllers that games treat as real hardware: Xbox, " +
            "PlayStation, Nintendo and Steam pads, SInput pads, MIDI output, a keyboard and mouse, or a custom device " +
            "such as a flight stick or a wheel. HIDMaestro creates the virtual gamepads, SDL3 reads controllers, and " +
            "Linux reads keyboards and mice and carries MIDI in and out.",
        ["About_Tagline"] = "Modern fork of x360ce, rebuilt with SDL3 and .NET 10",
        ["About_LicenseText"] = "This software is licensed under CC BY-NC-SA 4.0 (Creative Commons Attribution-NonCommercial-ShareAlike 4.0 " +
            "International). Gamepad-Asset-Pack by AL2009man (MIT) supplies the 2D controller assets. GestureSign by " +
            "TransposonY (GPL-2.0) was read as documentation for the AngularMarginRecognizer, and none of its code " +
            "ships. Handheld Companion (CC BY-NC-SA 4.0) supplies the Xbox 360 and Steam Deck 3D models PadForge adapts. " +
            "HelixToolkit, HIDMaestro, and WPF UI are licensed under the MIT License. $Q Recognizer by Magrofuoco, Vatavu, Anthony, and " +
            "Wobbrock (BSD 3-Clause) is the reference for the touchpad ShapeRecognizer, a C# re-derivation. SDL3 is " +
            "licensed under the zlib License. x360ce (LGPL-3.0-or-later) is the original codebase PadForge was forked " +
            "from. Zergatul.Obs.InputOverlay by Igor Budzhak (MIT) supplies the mouse artwork.",
        // The update check's answer where a version has no build for the
        // processor, and Remote Link's status where its identity was made on
        // another machine (IdentityProtector.cs 128). Both name a PC, and
        // either machine may be a box.
        ["Update_NoBuildForThisPc"] = "The newest version has no build for this device\u2019s processor yet.",
        // The update card while the helper installs: it stops this program and
        // starts it again, and the page waits for it.
        ["Box_Update_NoRoom"] = "This device\u2019s storage is full.",
        ["Box_Update_Installing"] = "Installing the update. PadForge restarts when it is done, and then this page comes back by itself.",
        ["RemoteLink_StatusWrongMachine"] = "Remote Link identity is secured to another device. Switch to a portable mode on the " +
            "original device to move it.",
        // Head Tracking. The box reads OpenTrack's UDP output. FreeTrack's
        // shared memory and OpenXR's runtime are Windows' own, and the page
        // has no switch for either (web/pages/extras.js), so the texts leave
        // them and the VR headset out.
        ["Dashboard_HeadTrackingFooter"] = "Works with OpenTrack and any tracker that sends OpenTrack\u2019s UDP output.",
        ["Dashboard_HeadTrackingDesc"] = "Reads a head pose from OpenTrack\u2019s UDP output and exposes it as six axes on a Head Tracker " +
            "device: yaw, pitch, roll, and the three translations. Map head yaw to a stick axis to look around while " +
            "both thumbs stay on the buttons.",
        ["Dashboard_HeadTrackingEnable_Tooltip"] = "Receive head tracking over UDP.",
        // The Test Controller's By Hand. The page is used on a phone too, so
        // the text names no mouse.
        ["Plugins_TC_ByHand_Help"] = "Stops the motion. Set its inputs below.",
        ["Extras_PageLine_HeadTracking"] = "Look around with a head tracker while both thumbs stay on the buttons.",
        ["Extras_Tile_HeadTracking"] = "Look around with a head tracker.",
        // Game Telemetry's text without Assetto Corsa's shared memory, which
        // the page's own footer says this device cannot read
        // (Dashboard_GameTelemetryFooter), and the tooltip of Moves
        // Relatively without its sentence on DirectInput.
        ["Dashboard_GameTelemetryDescription"] = "Puts the telemetry driving games send on the Game Telemetry row of the Devices page. Map " +
            "its speed, pedals and gears like any input, trigger macros with them, or test them in a Custom Expression. " +
            "While it listens, a wheel\u2019s RPM shift LEDs read the game from here too.",
        ["Mapping_AxisRelative_Tooltip"] = "For a trackball or a spinner that reports how far it turned. When on, the axis holds a position " +
            "as Mouse Travel does and takes the travel settings.",
        // The Lighting card's switch that stops a slot from lighting a device,
        // without the sentence on a vendor row. The box lights a device itself
        // and has no row that stands for a maker's software.
        ["Pad_Lighting_ControlDevice_Tooltip"] = "Off stops this virtual controller from lighting the device. A Set Chroma " +
            "Color macro on this virtual controller still paints a Razer device.",
        // The snapshot's tooltip on the Settings page, which names the system a
        // snapshot takes. The page has no switch for the diagnostics log, so
        // the sentence on the log is left out.
        ["Settings_DiagnosticsSnapshotTooltip"] = "Takes the app, Linux, your devices and settings as they are now, with the " +
            "most recent engine events, and opens them for you to read before you save them.",
        // PadForge reads Razer's analog keyboards through Razer Synapse, which
        // runs on Windows alone, so Razer is not among the makers here. The
        // makers' own configurators run on a PC too, where they do not hold a
        // keyboard that is plugged into the box.
        ["Settings_AnalogKeyboardsTooltip"] = "Reads how far every key is pressed on analog keyboards from Wooting, " +
            "SteelSeries, Keychron, NuPhy, DrunkDeer, AULA, and other makers, each as its own device row. The documentation " +
            "lists every supported model.",
        // A subscribed config lies in the Steam folder of a PC. The box has
        // none, so a config without a file can only be opened on Steam
        // Workshop.
        ["Settings_ShowLegacyConfigsTooltip"] = "Some older configs have no downloadable file on Steam\u2019s CDN. PadForge " +
            "lists them with a Legacy badge and offers to open the config on Steam Workshop.",
        // Set Chroma Color. PadForge hands the color to Razer Synapse, which
        // paints all devices of a kind and has a row for every Razer device at
        // once. The box has no Synapse and colors the assigned devices itself.
        ["MacroAction_SetChromaColor_Tooltip"] = "Paints the Razer devices assigned to this virtual controller one color while " +
            "the action runs.",
        ["MacroAction_SetChromaColor_Hint"] = "For the duration above, paints this color on the Razer devices assigned to this " +
            "virtual controller. It overrides the lighting any virtual controller sets under Lights & Sound, then hands the " +
            "lighting back. To hold the color for as long as the trigger is held, use While Held with Until Release. When two " +
            "macros paint at once, the one lower in the list wins, so put a full-press macro below its soft-press twin. When " +
            "macros on two virtual controllers paint the same Razer device, the smaller player number wins.",
        // PadForge says that an iCade pad's letters still reach the program in
        // the foreground. The box has no program there.
        ["Devices_ReadAsICadeTooltip"] = "For a pad in iCade mode, which pairs as a Bluetooth keyboard and types a letter for " +
            "each press and each release. PadForge reads it as a controller.",
        // The play time on a keyboard's screen and on its overlay, without the
        // sentence on a profile tied to a game's program. The game runs on
        // another machine, and the box does not see it start.
        ["KeyboardScreen_Hint_PlayTime"] = "The screen shows the hours and minutes since the active profile switched in. Under " +
            "the Default profile it counts from the engine\u2019s start.",
        ["KeyboardScreen_Hint_PlayTime_Overlay"] = "The overlay shows the hours and minutes since the active profile switched " +
            "in. Under the Default profile it counts from the engine\u2019s start.",
        // The preview of a mouse family follows a mouse that is plugged into
        // the box. The mouse of the PC that shows the page does not move it.
        ["Mapping_Preview_Moving"] = "Previewing. Move the mouse plugged into this device.",
        ["Mapping_Preview_Tooltip"] = "Shows how this family follows the mouse plugged into this device. Nothing is mapped " +
            "until you pick it.",
        // Rumble from the bass. PadForge listens to the sound of the PC it runs
        // on. The box hears what a computer plays to a virtual PlayStation
        // controller, the one kind that takes sound.
        ["Pad_AudioTriggerRumble_Description"] = "Drive the trigger motors from the bass in the sound your computer plays to " +
            "this virtual controller. Only a PlayStation virtual controller takes sound.",
        ["Settings_AudioRumbleDesc"] = "Drive controller rumble from the bass in the sound your computer plays to this virtual " +
            "controller. Only a PlayStation virtual controller takes sound.",
        ["Pad_AudioRumble_FoldHint"] = "Rumble from the bass in your computer\u2019s sound",
        // The Audio card. On a PC the sound that is mirrored and the output of
        // a pad with no speaker are both the system default output. On the box
        // the first is the computer's, and the second is the box's own.
        ["Pad_Audio_Mirror_Tooltip"] = "Plays the sound your computer plays to a virtual controller on this controller\u2019s " +
            "built-in speaker. Works over USB and Bluetooth.",
        ["Pad_Audio_NoSpeakerRoute"] = "PadForge has no path to a speaker on the selected device over this connection. Macro sounds " +
            "for this pad play on the sound output of the device that runs PadForge.",
        // A game's haptics on a pad's own actuators. PadForge calls the PC that
        // the pad hangs on and the PC whose sound it plays by one name. Here the
        // pad hangs on the box, and the sound is the computer's.
        ["Pad_Audio_PersonaHaptics_Tooltip"] = "When a game drives this slot as a virtual DualSense with authored haptic audio, " +
            "play that track on this controller\u2019s actuators. A Steam Controller 2026 on this device and a Flydigi Apex 6 Pro " +
            "play the track itself. Every other controller gets tones derived from the audio, which approximate the designer\u2019s " +
            "feel rather than reproduce it.",
        ["Pad_Audio_TritonLowPass_Tooltip"] = "Keeps the sounds PadForge plays on this controller, its own and your computer\u2019s, " +
            "below this frequency, so the grips vibrate instead of audibly playing sound. Around 250 Hz the actuators start to " +
            "become audible. Raise it for sharper detail, lower it for quieter play.",
        // Adaptive triggers without the game mods. A mod sends its trigger
        // effects to a program on the PC that runs the game, so none of them
        // reaches the box.
        ["Pad_ImpulseTriggers_AtTranslate_Tooltip"] = "When a game drives this slot as a virtual DualSense, or a macro plays " +
            "an Adaptive Trigger Effect, the vibration-style adaptive trigger effects play on this controller\u2019s impulse " +
            "trigger motors. Resistance-style effects have no vibration equivalent and are ignored.",
        ["Pad_AdaptiveTriggers_Subtitle"] = "Configure trigger feedback effects on the assigned physical DualSense. Trigger " +
            "effects from a game are forwarded automatically. Settings here add a user-configured layer that runs when no game " +
            "is writing.",
        ["Pad_AdaptiveTriggers_Subtitle_Flydigi"] = "Configure trigger feedback effects on this controller\u2019s force " +
            "triggers. Trigger effects from a game on a virtual DualSense play automatically. Settings here add a " +
            "user-configured layer that runs when no game is writing.",
        ["Pad_AdaptiveTriggers_Subtitle_FlydigiVibration"] = "Configure trigger feedback effects on this controller. Its " +
            "triggers vibrate and do not resist, so each effect plays as a vibration that follows what the effect does: a " +
            "burst where a trigger breaks, a build-up and a release for a bow. Trigger effects from a game on a virtual " +
            "DualSense play automatically. Settings here add a user-configured layer that runs when no game is writing.",
        // The reset of an Extended slot's fields, without the OEM override
        // flag. That flag names a controller in the registry of Windows.
        ["Pad_ExtendedResetDefaultsTooltip"] = "Snap every override field back to the current profile\u2019s catalog values " +
            "(Product String, VID, PID, stick/trigger/POV/button counts, Force Feedback).",
        // The box holds a copy of a package that the page sends, and the copy
        // of one that has left the list goes at the next start (PageRoot.Packages.cs).
        ["Pad_Audio_Packages_Remove_Tooltip"] = "Remove the selected package from the list.",
        ["Pad_Menus_IconPackages_Remove_Tooltip"] = "Remove the selected package from the list.",
        // What an imported Steam config would run or start. The box starts no
        // program that a config names.
        ["Import_NoteRuns_Format"] = "Its buttons run these on a PC, and nothing here: {0}.",
        ["Import_NoteStarts_Format"] = "On a PC it starts this program when it loads. Here it starts nothing: {0}.",
        // DS4Windows' file of special actions, which PadForge looks for beside
        // the folder of the profiles. The box gets each file from the page
        // (ImportNotes.cs).
        ["Import_Tr_ActionNotFound"] = "This profile uses a special action from DS4Windows\u2019 Actions.xml: {0}. Import that " +
            "file first, then this profile.",
        ["Box_Import_ActionsKept"] = "PadForge has read the special actions. Now import the profile that uses them.",
        // Why a line of an import does nothing on the box (ImportNotes.cs).
        ["Box_Import_NoPlace"] = "A virtual mouse moves the pointer. It cannot put it in a place or keep it in an area.",
        ["Box_Import_NoScreenKeyboard"] = "PadForge has no on-screen keyboard on this device.",
        ["Box_Import_OwnKeyboard"] = "What is connected to this device reaches the computer only where it is mapped.",
        // Text Block. PadForge hands the text to Windows, which takes any
        // character. The box presses the keys of a keyboard, in the layout
        // chosen on the Settings page (Box_KeyboardLayout), so a character
        // needs a key there.
        ["MacroAction_TextBlock_Tooltip"] = "Types the text as keystrokes when the macro runs. A character that has no key in " +
            "the layout under Keyboard Layout in Settings is left out. Newlines press Enter. Pasted tab characters press Tab " +
            "(typing Tab here moves to the next field). Use Key Press for key combos.",
        // The profile shortcut as a macro action, without showing or hiding the
        // window. The page is in a browser, and the box has no window of its
        // own.
        ["MacroAction_ProfileShortcut_Tooltip"] = "Does what a profile shortcut does: loads a named profile, the next one or " +
            "the previous one, or turns the virtual controllers off and on.",
        // PadForge lists a theme file or a colorway file by its path and reads
        // it there. A browser hands over the file and not its path, so the box
        // keeps a copy.
        ["Settings_ThemeAddTip"] = "List a theme file. PadForge keeps a copy of it.",
        ["Colorway_AddTip"] = "List a colorway file. You can also drop one on the picture. PadForge keeps a copy of it.",
        // Why Add a Controller cannot make a VR controller, without the
        // sentence that Settings installs SteamVR, which Linux on the box
        // cannot run.
        ["AddController_VrNeedsSteamVr"] = "Needs SteamVR.",
    };

    /// <summary>The keys that borrow another key's words, in every language.
    /// The first choice of a Keyboard + Mouse slot's device pickers is
    /// Windows Input (Strings.resx 5658-5660 at bb59658c8, KbmDeviceCatalog.cs 63-79),
    /// which on the box is the default model (KbmDefaults.cs), so it reads
    /// Default, PadForge's word for a headset path left to the device
    /// (5489). A MIDI controller that could not be made names Windows MIDI
    /// Services as the cause and where to look, which the box has not, so it
    /// reads as any other controller that could not be made.</summary>
    static readonly Dictionary<string, string> s_borrowedWords = new(StringComparer.Ordinal)
    {
        ["Pad_Kbm_Device_WindowsInput"] = "Pad_Audio_OutputPath_Auto",
        ["Status_MidiCreateFailed_Format"] = "Status_SlotCreateFailed_Format",
        ["Status_MidiNotRunning_Format"] = "Status_SlotCreateFailed_Format",
    };

    /// <summary>Sets the seam, as the box readies PadForge's services
    /// (BoxCore). Strings.Get asks it first and reads the resource itself for
    /// any key it answers null for.</summary>
    internal static void Apply() => Strings.ValueSeam = Of;

    /// <summary>A key's words in the picked language: the box's own where it
    /// has them (BoxWord), Linux in Windows' place for the keys that name
    /// it, or null for any other key.</summary>
    internal static string Of(string key) => Of(key, CultureInfo.CurrentUICulture);

    /// <summary>The same for <paramref name="culture"/>, which the page's
    /// word script asks for (PageWords.cs).</summary>
    internal static string Of(string key, CultureInfo culture)
    {
        string own = BoxWord(key, culture);
        if (own != null || !s_keys.Contains(key)) return own;
        own = Strings.ResourceManager.GetString(key, culture);
        foreach (string windows in s_windows) own = own?.Replace(windows, "Linux", StringComparison.Ordinal);
        return own;
    }

    /// <summary>The box's words for a key in
    /// <paramref name="culture"/>: in English, in each language words/ has a
    /// file for, looked up as a ResourceManager looks a string up (the
    /// culture, then its parents), and in any language that reads the key in
    /// English because it has no translation of it (LanguageCatalog.cs
    /// 47-51), as every language reads a key that only the box has while its
    /// file leaves the key out. Null for any other key, and for a key of
    /// PadForge's a language's file does not have, which then reads
    /// PadForge's translation. A key that borrows another's words
    /// (s_borrowedWords) takes them as PadForge has them in that
    /// culture.</summary>
    internal static string BoxWord(string key, CultureInfo culture)
    {
        if (s_borrowedWords.TryGetValue(key, out string lender)) return Strings.ResourceManager.GetString(lender, culture);
        if (!s_boxWords.TryGetValue(key, out string words)) return null;
        for (CultureInfo c = culture; c.Name.Length > 0; c = c.Parent)
            if (Translated(c.Name)?.TryGetValue(key, out string own) == true) return own;
        if (culture.TwoLetterISOLanguageName == "en") return words;
        string padForge = Strings.ResourceManager.GetString(key, culture);
        return padForge == Strings.ResourceManager.GetString(key, CultureInfo.InvariantCulture) ? words : null;
    }

    /// <summary>The keys of the box's words that start with
    /// <paramref name="prefix"/>.</summary>
    internal static IEnumerable<string> BoxKeys(string prefix) =>
        s_boxWords.Keys.Where(k => k.StartsWith(prefix, StringComparison.Ordinal));

    /// <summary>The files of words/ read so far, by culture name, null for a
    /// culture without one.</summary>
    static readonly ConcurrentDictionary<string, Dictionary<string, string>> s_translated = new(StringComparer.Ordinal);

    static Dictionary<string, string> Translated(string culture) => s_translated.GetOrAdd(culture, static name =>
    {
        using Stream file = typeof(PlatformWords).Assembly.GetManifestResourceStream("BoxModel.Words." + name + ".json");
        return file == null ? null : JsonSerializer.Deserialize<Dictionary<string, string>>(file);
    });
}
