// Automation on the page's root: the Extras page's Automation, its network
// door, Answer From Another Device and Scripts, the question card and the
// dialogs (AutomationDialogs.cs), and the title bar's mark of the programs
// connected (Automation.cs).
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Services.Automation;
using PadForge.Services.Install;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>Whether the box offers outside programs, scripts and
    /// assistants (OutsidePrograms.cs). The page draws their parts only
    /// then.</summary>
    public bool OffersOutsidePrograms => OutsidePrograms.Offered;

    /// <summary>The title bar's mark (MainWindow.xaml 141-168).</summary>
    public ConnectedMarkView ConnectedMark => _core.ConnectedMark;

    /// <summary>The names scripts have given values, which a macro variable's
    /// Script Value source offers (PadPage.xaml 14145-14156).</summary>
    public System.Collections.ObjectModel.ObservableCollection<string> ScriptValueNames => PadForge.ViewModels.ScriptValueNames.Items;

    /// <summary>What the Automation page has of its own on the Dashboard,
    /// before a page reads it.</summary>
    void StartAutomationPage()
    {
        _extrasPage ??= new ExtrasPage { DataContext = _main.Dashboard };
        // PadForge asks a copy of itself which assistant programs of this
        // machine it knows (DashboardViewModel.AutomationPage.cs 294-314). The
        // box runs none, so the answer names none and no copy starts.
        _main.Dashboard.AssistantInstallSeam = _ => Task.FromResult(new InstallRun(UserInstall.Done, null, string.Empty));
        _main.Dashboard.ScriptsCardModel = _extrasPage.ScriptsCardModel;
        _main.Dashboard.FollowActivityPage();
        AutomationOnPage.Shows = _main.Dashboard;
    }

    /// <summary>The Dashboard's members that stay off the page: PadForge's
    /// whole list of calls, whose newest AutomationActivityPage has.</summary>
    static readonly string[] s_offThePage = { "RemoteLink", "AutomationActivity" };

    /// <summary>The web access members the page reads: the network door's.
    /// Nothing of the door to the web, which the box keeps off
    /// (MainWindow.Web.cs).</summary>
    static readonly string[] s_networkDoor =
    {
        "IsNetworkOn", "ResetSettingCommand", "ShowsNoAddress", "NetworkAddresses", "NetworkPortText", "ChangePortCommand",
        "NetworkLine", "HasNetworkNote", "NetworkNote", "HasNetworkKeys", "NetworkKeys", "AddKeyCommand",
    };

    partial void ConfigureAutomation(GraphWriter gw)
    {
        gw.Only[typeof(WebAccessViewModel)] = s_networkDoor;
        // The Scripts card without its rows: each installs a library in the
        // folder its language reads for the user of a PC, and the box has no
        // such user. Save a Library hands the page the file.
        gw.Only[typeof(ScriptLibraryRows)] = new[] { "AnyInstalled", "HasNote", "Note" };
        gw.Only[typeof(RequestCard)] = RequestCard.PageMembers;
        gw.Only[typeof(PickDevicesDialog)] = PickDevicesDialog.PageMembers;
        gw.Only[typeof(PickDevicesDialog.Row)] = PickDevicesDialog.RowMembers;
        gw.Only[typeof(NetworkAssistantDialog)] = NetworkAssistantDialog.PageMembers;
        gw.Only[typeof(NetworkPortDialog)] = NetworkPortDialog.PageMembers;
        gw.Only[typeof(AnswerPairOnPage)] = AnswerPairOnPage.PageMembers;

        // The extra whose page shows, or none (ExtrasPage.xaml.cs, ExtraShown):
        // Automation's page asks for the assistant programs again (405-409), the
        // network row reads where the door stands (AssistantsWebCard.xaml.cs
        // 43-52), and the mark hides on it. arg: {"key": text or null}.
        Add(gw, typeof(PageRoot), "ExtraShown", (_, a, _) =>
        {
            string key = a.ValueKind == JsonValueKind.Object && a.TryGetProperty("key", out var k) && k.ValueKind == JsonValueKind.String ? k.GetString() : null;
            _core.ShowExtra(key);
            FollowTouchController(key);
            if (key != "Automation") return;
            _ = _main.Dashboard.RefreshAssistantRowsAsync();
            _main.Dashboard.WebAccess?.Refresh();
        });
        // The mark's click opens Automation's page (MainWindow.Automation.cs
        // 255-256), whose Extras the box moves to. The page opens the extra. No
        // arg.
        Add(gw, typeof(PageRoot), "ConnectedMark_Click", (_, _, _) => _core.NavigateToTag("Extras"));

        // Export Activity (ExtrasPage.xaml.cs 361-384): the file goes to the
        // page that asked, as a download. No arg.
        Add(gw, typeof(DashboardViewModel), "ExportAutomationActivity_Click", (_, _, _) =>
            Hand(ExtrasPage.ActivityFileName(DateTime.Now), ExtrasPage.ActivityFile(_main.Dashboard.AutomationActivityText())));
        // Save a Library (320-354), with the library in the place of the Save
        // dialog's file type. arg: {"index": n}.
        Add(gw, typeof(DashboardViewModel), "SaveAutomationLibrary_Click", (_, a, _) =>
        {
            var all = AutomationLibraries.All;
            if (!TryInt(a, "index", out int index) || index < 0 || index >= all.Count) return;
            Hand(all[index].FileName, BoxLibraries.Read(all[index].Kind));
        });

        Add(gw, typeof(PickDevicesDialog), "Ok_Click", (o, a, _) => ((PickDevicesDialog)o).PressOk(a));
        Add(gw, typeof(PickDevicesDialog), "Cancel", (o, _, _) => ((PickDevicesDialog)o).PressCancel());

        Add(gw, typeof(NetworkPortDialog), "Ok_Click", (o, a, _) => ((NetworkPortDialog)o).PressOk(a));
        Add(gw, typeof(NetworkPortDialog), "Cancel", (o, _, _) => ((NetworkPortDialog)o).PressCancel());

        Add(gw, typeof(NetworkAssistantDialog), "Make_Click", (o, a, _) => ((NetworkAssistantDialog)o).PressMake(a));
        Add(gw, typeof(NetworkAssistantDialog), "Host_Changed", (o, a, _) => ((NetworkAssistantDialog)o).PickHost(a));
        Add(gw, typeof(NetworkAssistantDialog), "CopyKey_Click", (o, _, _) => ((NetworkAssistantDialog)o).PressCopyKey());
        Add(gw, typeof(NetworkAssistantDialog), "CopyLine_Click", (o, _, _) => ((NetworkAssistantDialog)o).PressCopyLine());
        Add(gw, typeof(NetworkAssistantDialog), "Done_Click", (o, _, _) => ((NetworkAssistantDialog)o).PressDone());
        Add(gw, typeof(NetworkAssistantDialog), "Cancel", (o, _, _) => ((NetworkAssistantDialog)o).PressCancel());

        Add(gw, typeof(AnswerPairOnPage), "Cancel_Click", (o, _, _) => ((AnswerPairOnPage)o).PressCancel());
    }

    /// <summary>Hands bytes to the page that asked, as the page's other
    /// downloads go (Transfers.cs). Nothing goes for no bytes.</summary>
    static void Hand(string name, byte[] bytes)
    {
        if (bytes == null || bytes.Length == 0) return;
        using var save = Transfers.ArmSave();
        var dialog = new Microsoft.Win32.SaveFileDialog { FileName = name };
        if (dialog.ShowDialog() != true) return;
        System.IO.File.WriteAllBytes(dialog.FileName, bytes);
        if (save.Offer() is not { } token) return;
        Connection.Current?.Tell("transfer", w =>
        {
            w.WriteString("name", save.Name);
            w.WriteString("url", PageServer.TransferPath + token);
        });
    }
}
