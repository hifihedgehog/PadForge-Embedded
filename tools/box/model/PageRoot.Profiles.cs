// The Profiles page's calls on the profile dialog the page shows. The card
// commands are SettingsViewModel's own, which the page invokes, and
// PadForge's handlers take their events (Profiles.cs, lines.json
// MainWindow.Profiles.cs).
using System.Collections.Generic;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>MainWindow's steps for the Profiles page, made once for the
    /// root, since Configure runs for each page connection.</summary>
    PadForge.MainWindowProfiles _profiles;

    /// <summary>MainWindow's Profiles page, for its starter tiles.</summary>
    public ProfilesPage ProfilesPage => _core.ProfilesPageView;

    partial void ConfigureProfiles(GraphWriter gw)
    {
        if (_profiles == null)
        {
            _profiles = new PadForge.MainWindowProfiles(_core);
            // MainWindow takes the card commands' events once, as its
            // window is made (MainWindow.xaml.cs 576-586).
            _profiles.Subscribe();
            _profiles.WirePage();
            // After ShowStarters, which the page's constructor subscribed
            // first (ProfilesPage.xaml.cs 38), the page hears of the new tiles.
            PadForge.Resources.Strings.Strings.CultureChanged += _core.ProfilesPageView.StartersShown;
        }
        gw.Only[typeof(ProfilesPage)] = new[] { "StarterTilesItems" };
        // The page reads the dialog's title, its subtitle and what its
        // controls hold (Profiles.cs), and none of the window's own members.
        // It sets GameLookSwitchIsChecked alone, the game look's switch.
        gw.Only[typeof(ProfileDialog)] = ProfileDialog.PageMembers;
        // Import Profile for another tool's config: what its controls hold
        // (Profiles.cs), its runs' text and size, and none of the window's
        // own members. ImportReportRow's members all go.
        gw.Only[typeof(ImportConfigDialog)] = new[]
        {
            "SourceTextInlines", "StatCleanNumText", "StatCleanNumForeground", "StatPartialNumText",
            "StatPartialNumForeground", "StatSkippedNumText", "StatSkippedNumForeground", "NoteTextText",
            "NoteTextVisible", "BodyPanelMarginBottom", "ImportButtonIsEnabled", "NeedsLookListItems",
            "NeedsLookBlockVisible", "CleanListItems", "CleanBlockVisible",
        };
        gw.Only[typeof(System.Windows.Documents.Run)] = new[] { "Text", "FontSize" };
        // Save, and Enter in the dialog, since Save is IsDefault
        // (ProfileDialog.xaml 26-29). arg: { "NameBoxText": text,
        // "ExecutablePaths": [ text ], "PollingRateBoxSelectedIndex": n,
        // "PollingCustomBoxText": text, "CustomPollingHz": n or null }. A
        // call with a bad arg does nothing.
        Add(gw, typeof(ProfileDialog), "SaveButton_Click", (o, a, _) =>
        {
            if (a.ValueKind != JsonValueKind.Object || !TryInt(a, "PollingRateBoxSelectedIndex", out int index) || index < -1)
                return;
            var games = new List<string>();
            if (a.TryGetProperty("ExecutablePaths", out var list))
            {
                if (list.ValueKind != JsonValueKind.Array) return;
                foreach (var g in list.EnumerateArray())
                {
                    if (g.ValueKind != JsonValueKind.String) return;
                    games.Add(g.GetString());
                }
            }
            double? held = null;
            if (a.TryGetProperty("CustomPollingHz", out var h) && h.ValueKind != JsonValueKind.Null)
            {
                if (h.ValueKind != JsonValueKind.Number) return;
                held = h.GetDouble();
            }
            _profiles.Save((ProfileDialog)o, StringOf(a, "NameBoxText") ?? string.Empty, games, index,
                StringOf(a, "PollingCustomBoxText") ?? string.Empty, held);
        });
        // Cancel, and Escape (ProfileDialog.xaml 20-21). No arg.
        Add(gw, typeof(ProfileDialog), "Cancel", (o, _, _) => _profiles.Cancel((ProfileDialog)o));
        // Get the Picture, the button in the game look's line
        // (ProfileDialog.xaml 73-75). No arg.
        Add(gw, typeof(ProfileDialog), "GameLookGet_Click", (o, _, _) => ((ProfileDialog)o).PressGetPicture());
        // A row of the title bar's profile switcher (MainWindow.xaml.cs
        // 5834-5997 at b09a9a31c), which lists the Profiles page's ProfileItems: the
        // row's click runs ActivateProfileFromSwitcher (5976-5980 and
        // 5999-6029), which loads the row's profile as Load does, or goes
        // back to Default. arg: the row, as {"$ref": id}, one of
        // ProfileItems.
        Add(gw, typeof(PadForge.ViewModels.SettingsViewModel), "ActivateProfileFromSwitcher", (o, a, ids) =>
        {
            if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("$ref", out var r) || r.ValueKind != JsonValueKind.Number
                || ids.Find(r.GetInt64()) is not PadForge.ViewModels.ProfileListItem row
                || !((PadForge.ViewModels.SettingsViewModel)o).ProfileItems.Contains(row)) return;
            _profiles.PickFromSwitcher(row);
        });
        // A card's Export, the More menu's item (ProfilesPage.xaml.cs
        // 133-151), with the file handed to the page that asked. arg:
        // { "$ref": card }. PadForge's lines run as the command runs them
        // (MainWindow.xaml.cs 7221-7292), with the save dialog armed for
        // this call alone (Transfers.cs). When they wrote the file, the page
        // gets { "op": "transfer", "name": text, "url": text } and fetches
        // the url once.
        Add(gw, typeof(PadForge.ViewModels.SettingsViewModel), "ExportProfile", (o, a, ids) =>
        {
            if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("$ref", out var r) || r.ValueKind != JsonValueKind.Number
                || ids.Find(r.GetInt64()) is not PadForge.ViewModels.ProfileListItem card) return;
            var settings = (PadForge.ViewModels.SettingsViewModel)o;
            if (!settings.ExportProfileCommand.CanExecute(card)) return;
            string token;
            using (var save = Transfers.ArmSave())
            {
                settings.ExportProfileCommand.Execute(card);
                token = save.Offer();
                if (token != null)
                {
                    string name = save.Name;
                    Connection.Current?.Tell("transfer", w =>
                    {
                        w.WriteString("name", name);
                        w.WriteString("url", PageServer.TransferPath + token);
                    });
                }
            }
        });
        // A file dropped on the Profiles page, which the page posted first
        // (PageServer.cs). arg: { "token": text }. PadForge's drop lines
        // run on it (ProfilesPage.xaml.cs 218-225 and MainWindow.xaml.cs
        // 7330-7388). A file the box did not take, or a token it does not
        // hold, does nothing.
        Add(gw, typeof(ProfilesPage), "ImportDroppedFiles", (_, a, _) =>
        {
            if (Transfers.TakeUpload(StringOf(a, "token"), out string path)) _profiles.Drop(path);
        });
        // Import Profile's Import (ImportConfigDialog.xaml 25-27). No arg.
        Add(gw, typeof(ImportConfigDialog), "Import_Click", (o, _, _) => _profiles.Import((ImportConfigDialog)o));
        // Its Cancel, and Escape (ImportConfigDialog.xaml 23). No arg.
        Add(gw, typeof(ImportConfigDialog), "Cancel", (o, _, _) => _profiles.CancelImport((ImportConfigDialog)o));
        // A starter tile's click, on the starter (ProfilesPage.xaml.cs
        // 95-103). No arg.
        Add(gw, typeof(PadForge.Services.StarterProfileInfo), "StarterTile_Click",
            (o, _, _) => _core.ProfilesPageView.StarterTileClicked((PadForge.Services.StarterProfileInfo)o));
        // The Shortcuts card, by the Profiles page's own lines on the
        // settings it shows (ProfilesPage.Shortcuts.cs). No arg.
        Add(gw, typeof(PadForge.ViewModels.SettingsViewModel), "AddShortcut_Click", (_, _, _) => _core.ProfilesPageView.AddShortcut());
        Add(gw, typeof(PadForge.ViewModels.ProfileShortcutViewModel), "ShortcutLearn_Click",
            (o, _, _) => _core.ProfilesPageView.Learn((PadForge.ViewModels.ProfileShortcutViewModel)o));
        Add(gw, typeof(PadForge.ViewModels.ProfileShortcutViewModel), "ProfileChoices_DropDownOpened",
            (o, _, _) => _core.ProfilesPageView.ProfileChoicesOpened((PadForge.ViewModels.ProfileShortcutViewModel)o));
        Add(gw, typeof(PadForge.ViewModels.ProfileShortcutViewModel), "DeviceChoices_DropDownOpened",
            (o, _, _) => _core.ProfilesPageView.DeviceChoicesOpened((PadForge.ViewModels.ProfileShortcutViewModel)o));
    }

    /// <summary>Why a page may not set the target's member or run its call
    /// of this name now, or null. While an icon picker is open, wherever it
    /// was opened, the page reaches only that picker. WPF captures the mouse
    /// to a popup that does not stay open (Popup.cs 1134-1176), so a press
    /// outside it reaches no other control and only closes it (1102-1122),
    /// which on the page is the picker's Dismiss (IconPicker.cs). WPF's
    /// ShowDialog turns off the program's other windows until the dialog
    /// closes (Window.cs 344-355), so while a dialog is open, a page changes
    /// nothing outside it. The dialogs are those MainWindow shows, which the
    /// settings hold, a pad's Shift Layer window, which its pad holds
    /// (ShiftDialog.cs), the confirm a pad's page asks, which its pad holds
    /// too (Confirm.cs), since ConfirmDialog.Show waits in ShowDialog
    /// (ConfirmDialog.xaml.cs 56-65), a pad's Release Test window, which
    /// its pad holds as well (ReleaseTest.cs), a pad's Record a Gesture
    /// dialog, which its pad holds too (TouchpadRecorder.cs), the Devices
    /// page's SDL mapping dialog, which the Devices view model holds
    /// (SdlMapping.cs), the Devices page's Map Key Lights, which the Devices
    /// view model holds too, with the picture in it (MapKeyLights.cs), the
    /// Devices page's NFC Tags, which it holds as well (NfcTags.cs), the
    /// Settings page's Add Rows and Download From, which the settings hold
    /// (DownloadFrom.cs), the Settings page's confirm and notice, which the
    /// settings hold too (Confirm.cs), the theme builder, which the settings
    /// hold as well (ThemeBuilder.cs), and whose notice over it leaves the
    /// page only the notice, as ShowDialog does (ConfirmDialog.xaml.cs
    /// 69-74), the shell builder, which the root holds
    /// (PageRoot.Shells.cs) and whose notice does the same, Controller
    /// Presets, which the settings
    /// hold (ManagePresets.cs), and the Extras page's Chat Commands and custom
    /// telemetry formats, which the Dashboard view model holds
    /// (ChatCommands.cs, TelemetryFormats.cs). The page sets the members of
    /// the formats and fields the telemetry formats dialog edits, as its
    /// XAML binds them. A keyboard screen's row opens its dialog, which the
    /// settings hold (KeyboardScreens.cs), and a picture it cannot read shows
    /// the settings' notice over it (KeyboardScreenDialog.xaml.cs 233), so
    /// while that notice is up, the page reaches only the notice. A Flydigi
    /// pad's Controller Screen opens its dialog, which the settings hold too
    /// (FlydigiScreen.cs). An Apex 4's Send, and a close while a send runs,
    /// ask the settings' confirm over it as ShowDialog does
    /// (FlydigiScreenDialog.xaml.cs 296-299 and 386-410), so while that
    /// confirm is up, the page reaches only the confirm. A Bliss-Box port's
    /// Player Number and Dreamcast Screen open their dialogs, which the
    /// settings hold (BlissBox.cs), and a picture the Dreamcast dialog cannot
    /// read shows the settings' notice over it (DreamcastScreenDialog.xaml.cs
    /// 139), so while that notice is up, the page reaches only the notice.
    /// Controller
    /// Presets'
    /// Delete asks the confirm over it as ShowDialog does
    /// (ManageProfilesDialog.xaml.cs 175-178), so while that confirm is
    /// up, the page reaches only the confirm. An Assign Shared Devices
    /// window is no dialog: PadForge shows it with Show (InputService.cs
    /// 729 at bb59658c8), so it refuses nothing, and while a dialog is open the page
    /// reaches it no more than the rest of the page, as ShowDialog turns it
    /// off with the program's other windows (RemoteAssignments.cs).
    ///
    /// Some calls stay open. The clipboard is the computer's, not a window's.
    /// A drop's later files wait behind the Import Profile dialog, which holds
    /// the drop's loop (ProfilesPage.xaml.cs 220-224, MainWindow.xaml.cs
    /// 7322). And a page says every few seconds that it still shows a gun's
    /// calibration, Arrange or an overlay's page, each of which ends when it
    /// hears nothing (GunCalibration.cs, ArrangeOnPage.cs, BoxOverlays.cs),
    /// and that it is hidden or shows again (CoreHost.PagesChanged). No person
    /// sends that.</summary>
    internal string Refuses(object target, string name)
    {
        var vm = _core.ViewModel;
        var s = vm?.Settings;
        if (s == null) return null;
        if (target is PageRoot && name is ("SetClipboardText" or "OverlayPageOpen" or "PageHidden")) return null;
        if (name == "Shown" && target is (GunCalibrationSurface or TouchControllerArrangeWindow)) return null;
        // A pairing dialog shows over every other window and dialog, as
        // WPF's ShowDialog turns the thread's other windows off (Window.cs
        // 355), so while one is up the page reaches only it
        // (RemoteLinkPair.cs).
        if (vm.Dashboard?.RemoteLinkPairDialog is { } pair)
            return ReferenceEquals(target, pair) ? null : "a dialog is open";
        // Remote Link's password dialog, as its pairing dialog
        // (RemoteLinkPassword.cs).
        if (vm.Dashboard?.RemoteLinkPasswordDialog is { } password)
            return ReferenceEquals(target, password) ? null : "a dialog is open";
        // A Bluetooth request shows over the page as a dialog, and while it
        // is up the page reaches only it (BoxBluetooth.cs). The question the
        // Pair dialog's Pair answers is not drawn, and the dialog stays on
        // top (PairQuestion).
        if (Bluetooth.Prompt is { } prompt && !ReferenceEquals(prompt, PairQuestion))
            return ReferenceEquals(target, prompt) ? null : "a dialog is open";
        // The Pair dialog is modal, as MainWindow shows it with ShowDialog
        // (MainWindow.xaml.cs 1033): the page reaches only the Bluetooth part
        // it drives and PadForge's dialog, whose families it shows.
        if (Bluetooth.PairOpen)
            return target is BluetoothRoot || target is BluetoothDevice || (target != null && ReferenceEquals(target, PairDevice))
                ? null : "a dialog is open";
        foreach (var pad in vm.Pads)
            if (pad.IconPicker is { } picker)
                return ReferenceEquals(target, picker) ? null : "the icon picker is open";
        object profile = s.ProfileDialog, import = s.ImportConfigDialog, copyFrom = s.CopyFromDialog, shift = null, confirm = null, pick = null,
            release = null, recorder = null, sdl = vm.Devices?.SdlMappingDialog, presets = s.ManageProfilesDialog,
            addRows = s.SdlMappingDialog, downloadFrom = s.DownloadFromDialog, chat = vm.Dashboard?.ChatCommandsDialog,
            notice = s.ConfirmDialog, builder = (object)s.ThemeBuilderDialog ?? ShellBuilder;
        var telemetry = vm.Dashboard?.CustomTelemetryFormatsDialog;
        object screen = s.KeyboardScreenDialog, flydigi = s.FlydigiScreenDialog;
        object blissPlayer = s.BlissBoxPlayerDialog, dreamcast = s.DreamcastScreenDialog;
        // The Devices page's Map Key Lights dialog and the picture in it,
        // which the page reaches as one window (MapKeyLights.cs).
        var mapKeyLights = vm.Devices?.MapKeyLightsDialog;
        object mapKeyLightsPicture = mapKeyLights?.Picture;
        // The Devices page's NFC Tags dialog (NfcTags.cs).
        object nfcTags = vm.Devices?.RegisterNfcTagDialog;
        // Its Voice Macros dialog (VoiceMacros.cs).
        object voice = vm.Devices?.RegisterVoicePhraseDialog;
        // Get Profiles and its Community panel, which the page reaches as one
        // window, except while the Import Profile report a file opens shows
        // over it (MainWindow.xaml.cs 7361, owner the dialog) or a confirm does.
        object getProfiles = s.GetProfilesDialog, getProfilesPanel = s.GetProfilesDialog?.CommunityPanel;
        foreach (var pad in vm.Pads)
        {
            shift ??= pad.ShiftDialog;
            confirm ??= pad.ConfirmDialog;
            release ??= pad.ReleaseTestDialog;
            recorder ??= pad.TouchpadRecorder;
            pick ??= pad.PickSoundDialog;
        }
        if (profile == null && import == null && copyFrom == null && shift == null && confirm == null && release == null && recorder == null
            && sdl == null && presets == null && addRows == null && downloadFrom == null && chat == null && telemetry == null && screen == null
            && pick == null && notice == null && builder == null && flydigi == null && getProfiles == null
            && mapKeyLights == null && nfcTags == null && voice == null && blissPlayer == null && dreamcast == null)
            return null;
        if (getProfiles != null && (import != null || notice != null)
            && (ReferenceEquals(target, getProfiles) || ReferenceEquals(target, getProfilesPanel)))
            return "a dialog is open";
        if (presets != null && confirm != null && ReferenceEquals(target, presets)) return "a dialog is open";
        if (builder != null && notice != null && ReferenceEquals(target, builder)) return "a dialog is open";
        if (flydigi != null && notice != null && ReferenceEquals(target, flydigi)) return "a dialog is open";
        if (dreamcast != null && notice != null && ReferenceEquals(target, dreamcast)) return "a dialog is open";
        if (screen != null && notice != null && ReferenceEquals(target, screen)) return "a dialog is open";
        if (target != null && (ReferenceEquals(target, profile) || ReferenceEquals(target, import)
            || ReferenceEquals(target, copyFrom) || ReferenceEquals(target, shift) || ReferenceEquals(target, confirm)
            || ReferenceEquals(target, release) || ReferenceEquals(target, recorder) || ReferenceEquals(target, sdl)
            || ReferenceEquals(target, presets)
            || ReferenceEquals(target, addRows) || ReferenceEquals(target, downloadFrom) || ReferenceEquals(target, chat)
            || ReferenceEquals(target, telemetry) || ReferenceEquals(target, screen) || ReferenceEquals(target, pick)
            || ReferenceEquals(target, notice) || ReferenceEquals(target, builder) || ReferenceEquals(target, flydigi)
            || ReferenceEquals(target, getProfiles) || ReferenceEquals(target, getProfilesPanel)
            || ReferenceEquals(target, mapKeyLights) || ReferenceEquals(target, mapKeyLightsPicture) || ReferenceEquals(target, nfcTags)
            || ReferenceEquals(target, voice) || ReferenceEquals(target, blissPlayer) || ReferenceEquals(target, dreamcast)))
            return null;
        if (telemetry != null && telemetry.Edits(target)) return null;
        if (target is ProfilesPage && name == "ImportDroppedFiles" && import != null) return null;
        return "a dialog is open";
    }
}
