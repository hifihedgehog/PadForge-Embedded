// Game Telemetry's Games PadForge Does Not Know (#531): its button, which
// opens the custom telemetry formats the page shows (TelemetryFormats.cs),
// the choices of the dialog's pickers, and the channels a macro variable on
// Game Telemetry can read, the custom formats' own among them.
using System.Collections.Generic;
using System.Collections.ObjectModel;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Common.Input.Telemetry;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>The choices of the custom formats dialog's pickers
    /// (TelemetryChoices, CustomTelemetryFormatEditor.cs 289-336), which
    /// PadForge's markup reads as statics (CustomTelemetryFormatsDialog.xaml
    /// 125, 143, 226 and 234).</summary>
    public TelemetryChoicesRoot TelemetryChoices { get; } = new();

    /// <summary>The entries of a macro variable's telemetry picker, which
    /// PadForge's markup reads as a static (PadPage.xaml 14138-14142). The
    /// page writes the picked one back as the variable's
    /// TelemetryOption.</summary>
    public ObservableCollection<TelemetryChannelOption> TelemetryChannelOptions => PadForge.ViewModels.TelemetryChannelOptions.Items;

    partial void ConfigureTelemetryFormats(GraphWriter gw)
    {
        _extrasPage ??= new ExtrasPage { DataContext = _main.Dashboard };
        // Games PadForge Does Not Know's button (ExtrasPage.xaml 1575-1577):
        // GameTelemetryFormatsButton_Click (ExtrasPage.xaml.cs 206-212),
        // which opens the dialog as the Dashboard's
        // CustomTelemetryFormatsDialog. No arg.
        Add(gw, typeof(DashboardViewModel), "GameTelemetryFormatsButton_Click", (_, _, _) => _extrasPage.GameTelemetryFormats());
        // The dialog, which the page shows from
        // Engine.CustomTelemetryFormatsDialog. The page reads what its
        // controls hold, and sets the picked format's members and its
        // fields' as the XAML binds them.
        gw.Only[typeof(CustomTelemetryFormatsDialog)] = CustomTelemetryFormatsDialog.PageMembers;
        // Add, Duplicate and Delete under the list (91-102), and Add Field
        // (269-280). No arg.
        Add(gw, typeof(CustomTelemetryFormatsDialog), "AddFormatButton_Click", (o, _, _) =>
            ((CustomTelemetryFormatsDialog)o).PressAddFormat());
        Add(gw, typeof(CustomTelemetryFormatsDialog), "DuplicateFormatButton_Click", (o, _, _) =>
            ((CustomTelemetryFormatsDialog)o).PressDuplicateFormat());
        Add(gw, typeof(CustomTelemetryFormatsDialog), "DeleteFormatButton_Click", (o, _, _) =>
            ((CustomTelemetryFormatsDialog)o).PressDeleteFormat());
        Add(gw, typeof(CustomTelemetryFormatsDialog), "AddFieldButton_Click", (o, _, _) =>
            ((CustomTelemetryFormatsDialog)o).PressAddField());
        // A field row's remove (253-260). arg: { "$ref": field }.
        Add(gw, typeof(CustomTelemetryFormatsDialog), "RemoveFieldButton_Click", (o, a, ids) =>
        {
            if (FieldOf(a, ids) is { } field) ((CustomTelemetryFormatsDialog)o).PressRemoveField(field);
        });
        // Save, and Enter, since Save is IsDefault (58-59), once the page has
        // sent the text a box still holds. No arg.
        Add(gw, typeof(CustomTelemetryFormatsDialog), "SaveButton_Click", (o, _, _) =>
            ((CustomTelemetryFormatsDialog)o).PressSave());
        // Cancel, and Escape, since Cancel is IsCancel (56-57). No arg.
        Add(gw, typeof(CustomTelemetryFormatsDialog), "CancelButton_Click", (o, _, _) =>
            ((CustomTelemetryFormatsDialog)o).PressCancel());
    }

    static TelemetryFieldEdit FieldOf(JsonElement a, ObjectIds ids) =>
        a.ValueKind == JsonValueKind.Object && a.TryGetProperty("$ref", out var r) && r.ValueKind == JsonValueKind.Number
            ? ids.Find(r.GetInt64()) as TelemetryFieldEdit
            : null;
}

/// <summary>The custom formats dialog's pickers' choices, each a Display and
/// a Value (TelemetryChoice, CustomTelemetryFormatEditor.cs 271-287).</summary>
public sealed class TelemetryChoicesRoot
{
    public IReadOnlyList<TelemetryChoice<CustomTelemetryKind>> Kinds => PadForge.ViewModels.TelemetryChoices.Kinds;
    public IReadOnlyList<TelemetryChoice<CustomTelemetryTarget>> Targets => PadForge.ViewModels.TelemetryChoices.Targets;
    public IReadOnlyList<TelemetryChoice<CustomTelemetryType>> Types => PadForge.ViewModels.TelemetryChoices.Types;
    public IReadOnlyList<TelemetryChoice<bool>> ByteOrders => PadForge.ViewModels.TelemetryChoices.ByteOrders;
}
