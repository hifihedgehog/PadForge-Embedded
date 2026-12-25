// The sidebar's and Add a Controller's calls on the page's root. Each runs
// MainWindow's own lines for its control, which MainWindowShell carries
// (lines.json, MainWindow.Shell.cs). The root holds what Add a Controller and
// the type bar show, and raises each member when a call sets it.
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Engine;
using PadForge.Resources.Strings;
using PadForge.ViewModels;

namespace BoxModel;

/// <summary>One choice of the type bar: the arguments of one AddChoice call
/// in AddRetypeButtons (MainWindow.xaml.cs 5760, 5805-5823 at bb59658c8) under
/// AddChoice's names, and whether it is the slot's type (5762). The page
/// draws the icon from <see cref="type"/>, which goes out as the enum's
/// name.</summary>
public sealed record TypeBarChoice
{
    public VirtualControllerType type { get; }
    public string name { get; }
    public string tip { get; }
    public bool available { get; }
    public bool active { get; }

    internal TypeBarChoice(VirtualControllerType type, string name, string tip, bool available, bool active)
    {
        this.type = type;
        this.name = name;
        this.tip = tip;
        this.available = available;
        this.active = active;
    }
}

/// <summary>One delete of a controller: the index that the controller at each
/// index has afterwards, and -1 where none is left. <see cref="Turn"/> counts
/// the deletes.</summary>
public sealed record SlotMove
{
    public int Turn { get; }
    public IReadOnlyList<int> To { get; }

    internal SlotMove(int turn, int[] to)
    {
        Turn = turn;
        To = to;
    }
}

public sealed partial class PageRoot
{
    /// <summary>The last deletes of controllers, the newest at the end. A
    /// page's address names a controller by its number, and a page that was
    /// behind another tab catches up on every delete it missed.</summary>
    public IReadOnlyList<SlotMove> SlotMoves { get; private set; } = [];

    /// <summary>Has the browser pages go along when controllers close up
    /// behind a deleted one, and the box leave the page of a controller that
    /// is not there. MainWindow does the first in DeleteSlotNow
    /// (MainWindow.xaml.cs 4998-5002) and the second once its sidebar's
    /// controllers changed (3917-3921).</summary>
    void FollowControllers()
    {
        _core.SlotsClosingUp += to =>
        {
            int turn = SlotMoves.Count == 0 ? 1 : SlotMoves[^1].Turn + 1;
            SlotMoves = SlotMoves.TakeLast(15).Append(new SlotMove(turn, to)).ToList();
            Raise(nameof(SlotMoves));
        };
        _main.NavControllerItemsRefreshed += (_, _) => _core.Dispatcher.BeginInvoke(new Action(() =>
            (_shell ??= new PadForge.MainWindowShell(_core)).LeaveGonePage()));
    }

    /// <summary>MainWindow's steps for these calls, made once for the root,
    /// since Configure runs for each page connection.</summary>
    PadForge.MainWindowShell _shell;

    /// <summary>What Add a Controller shows, as its last OpenAddController
    /// call built it (MainWindow.xaml.cs 6256), or null before the
    /// first.</summary>
    public AddControllerViewModel AddController { get; private set; }

    /// <summary>The type bar's choices for the slot its last ShowTypeBar
    /// call named, in PadForge's order, or null before the first.</summary>
    public IReadOnlyList<TypeBarChoice> TypeBar { get; private set; }

    // The box leaves out advice that applies to Windows alone. PadForge gives
    // a MIDI choice that cannot be made its Windows advice as the reason:
    // Windows MIDI Services in Settings, under Drivers
    // (ControllerTypeChoice.For, AddControllerViewModel.cs 103-110, and
    // AddRetypeButtons, MainWindow.xaml.cs 5838-5846). The box has no such
    // program, so it sends such a choice with its name as its tooltip, as For
    // gives a type with no reason, and no line. Its other members stay as
    // PadForge built them, and a choice without that advice goes out
    // unchanged. VR, which the box can never make, says that it needs SteamVR
    // (PlatformWords.cs, AddController_VrNeedsSteamVr).
    static bool HasPcAdvice(VirtualControllerType type, string tip)
        => type == VirtualControllerType.Midi && tip == Strings.Instance.Main_MIDI_NotRunning;

    static ControllerTypeChoice LeaveOutPcAdvice(ControllerTypeChoice c)
        => !HasPcAdvice(c.Type, c.ToolTip) ? c : new ControllerTypeChoice
        {
            Type = c.Type,
            AutomationId = c.AutomationId,
            Name = c.Name,
            Line = string.Empty,
            ToolTip = c.Name,
            IsAvailable = c.IsAvailable,
        };

    static AddControllerViewModel LeaveOutPcAdvice(AddControllerViewModel vm) => new()
    {
        Devices = vm.Devices,
        SelectedDevice = vm.SelectedDevice,
        Common = vm.Common.Select(c => LeaveOutPcAdvice(c)).ToArray(),
        More = vm.More.Select(c => LeaveOutPcAdvice(c)).ToArray(),
        FullNotice = vm.FullNotice,
    };

    static TypeBarChoice LeaveOutPcAdvice(TypeBarChoice c)
        => HasPcAdvice(c.type, c.tip) ? new TypeBarChoice(c.type, c.name, c.name, c.available, c.active) : c;

    partial void ConfigureShell(GraphWriter gw)
    {
        _shell ??= new PadForge.MainWindowShell(_core);
        // Add a Controller's opening, OpenAddController (MainWindow.xaml.cs
        // 6228-6241 at bb59658c8): what it shows, which MainWindow sets as the dialog's
        // DataContext (6233). Opening, closing and focusing the dialog are
        // the page's. arg: { "Device": a guid, or null for every unused game
        // controller }.
        Add(gw, typeof(PageRoot), "OpenAddController", (_, a, _) =>
        {
            var device = Guid.Empty;
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("Device", out var d)
                && d.ValueKind == JsonValueKind.String && !Guid.TryParse(d.GetString(), out device))
                return;
            AddController = LeaveOutPcAdvice(_shell.BuildAddController(device));
            Raise(nameof(AddController));
        });
        // The sidebar's power switch, OnSidebarPowerToggle (4824-4833).
        // arg: { "PadIndex": n }.
        Add(gw, typeof(PageRoot), "OnSidebarPowerToggle", (_, a, _) =>
        {
            if (TryPad(a, out int pad)) _shell.OnSidebarPowerToggle(pad);
        });
        // The pad page header's power button. SlotPower_Click
        // (PadPage.xaml.cs 2593-2601) raises SlotEnabledToggled with the slot
        // and its state in SettingsManager inverted, and MainWindow's handler
        // runs (MainWindow.xaml.cs 2489-2493 at bb59658c8). arg: { "PadIndex": n }.
        Add(gw, typeof(PageRoot), "SlotEnabledToggled", (_, a, _) =>
        {
            if (TryPad(a, out int pad))
                _shell.SlotEnabledToggled((pad, !PadForge.Common.Input.SettingsManager.SlotEnabled[pad]));
        });
        // Delete on a sidebar pill, a Home card or the pad page's More menu:
        // DeleteSlotDeferred (4954-4957), which runs DeleteSlotNow on the
        // dispatcher's next pass. arg: { "PadIndex": n }.
        Add(gw, typeof(PageRoot), "DeleteSlotDeferred", (_, a, _) =>
        {
            if (!TryPad(a, out int pad)) return;
            // The box's Xbox 360 layout picks move with the slots PadForge
            // moves down after the delete: the slots are read on the pass
            // before DeleteSlotNow's and the picks moved on the pass after.
            _core.Dispatcher.BeginInvoke(new Action(() => Xbox360Layouts.BeforeDelete(pad)));
            _shell.DeleteSlotDeferred(pad);
            _core.Dispatcher.BeginInvoke(new Action(Xbox360Layouts.AfterDelete));
            // The next controller moves to the place of the deleted one, where
            // the offer to assign a device can still stand although this
            // controller has the device. A device that comes or goes, or
            // another page, would take it away as well.
            _core.Dispatcher.BeginInvoke(new Action(() => _core.Input.ReEvaluateAssignOffersForNav()));
        });
        // A type chip's bar: ShowTypeBar (5609-5712) makes the bar and
        // AddRetypeButtons fills it (5706-5707). arg: { "PadIndex": n }.
        Add(gw, typeof(PageRoot), "ShowTypeBar", (_, a, _) =>
        {
            if (!TryPad(a, out int pad)) return;
            var bar = new List<TypeBarChoice>();
            _shell.AddRetypeButtons(bar, pad);
            TypeBar = bar.Select(c => LeaveOutPcAdvice(c)).ToList();
            Raise(nameof(TypeBar));
        });
        // A choice on the type bar: ChangeSlotType (4886-4936), which the
        // choice's click runs when it is not the slot's type (5795-5800).
        // arg: { "PadIndex": n, "Type": a VirtualControllerType name }.
        Add(gw, typeof(PageRoot), "ChangeSlotType", (_, a, _) =>
        {
            if (!TryPad(a, out int pad) || !a.TryGetProperty("Type", out var t) || t.ValueKind != JsonValueKind.String
                || !Enum.TryParse(t.GetString(), out VirtualControllerType type) || !Enum.IsDefined(type))
                return;
            _shell.ChangeSlotType(pad, type);
        });
        // Devices-page devices dropped on a sidebar card: OnSidebarCardDrop
        // (5481-5496) gives each to the card's slot. The page's drag carries
        // the rows the Devices page's drag sets (DevicesPage.xaml.cs
        // 1159-1287 at bb59658c8), as DroppedDevices reads them (5500-5507).
        // arg: { "PadIndex": n, "Devices": the rows, as {"$ref": id} each }.
        Add(gw, typeof(PageRoot), "OnSidebarCardDrop", (_, a, ids) =>
        {
            if (!TryPad(a, out int pad) || !a.TryGetProperty("Devices", out var list)) return;
            _shell.OnSidebarCardDrop(pad, Rows(list, ids).Select(r => r.InstanceGuid).ToArray());
        });
        // A sidebar card dropped on a Devices-page device card, on the
        // Devices page: TryAssignDeviceFromSidebarDrop (5450-5474), which the
        // end of a sidebar card's drag runs when the drop moved no card
        // (5362-5364). The page finds the device card under the drop.
        // arg: { "PadIndex": n, "Device": the row, as {"$ref": id} }.
        Add(gw, typeof(PageRoot), "TryAssignDeviceFromSidebarDrop", (_, a, ids) =>
        {
            if (TryPad(a, out int pad) && a.TryGetProperty("Device", out var d) && Row(d, ids) is DeviceRowViewModel row)
                _shell.TryAssignDeviceFromSidebarDrop(pad, row);
        });
    }

    /// <summary>The slot an arg's PadIndex names, when it names one.
    /// PadForge's buttons carry their own slot (MainWindow.xaml.cs 4844,
    /// 4967, PadPage.xaml.cs 2595), so MainWindow checks none. A page's arg
    /// is checked here, and a call with a bad one does nothing.</summary>
    bool TryPad(JsonElement a, out int padIndex)
    {
        padIndex = -1;
        return a.ValueKind == JsonValueKind.Object && a.TryGetProperty("PadIndex", out var p)
            && p.ValueKind == JsonValueKind.Number && p.TryGetInt32(out padIndex)
            && padIndex >= 0 && padIndex < _main.Pads.Count;
    }
}
