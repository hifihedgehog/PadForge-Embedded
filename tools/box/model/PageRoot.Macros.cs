// The macro editor's calls on the page's root: a step's Device and Axis
// pickers ask the pad's page for their lists, as PadForge's markup runs the
// page's handlers (SourcePickers.cs, lines.json PadPage.SourcePickers.cs).
using System.Linq;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Engine.Data;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureMacros(GraphWriter gw)
    {
        // The Device picker shows a device's ResolvedName and picks its
        // InstanceGuid (DisplayMemberPath and SelectedValuePath, PadPage.xaml
        // 14627-14628). The rest of a UserDevice is the device's state and
        // its live input, which the page does not read.
        gw.Only[typeof(UserDevice)] = new[] { "ResolvedName", "InstanceGuid" };
        // A step's Device picker, on its Loaded and each DropDownOpened
        // (PadPage.xaml 14630-14631): DeviceAxisPicker_DropDownOpened
        // (PadPage.xaml.cs 6472-6512) on the pad's page, which sets the
        // step's SourcePickers.Devices. arg: the step, as {"$ref": id}.
        Add(gw, typeof(PadViewModel), "DeviceAxisPicker_DropDownOpened", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (StepOf(pad, a, ids) is MacroAction step)
                pad.SourcePickersPage?.DeviceAxisPicker_DropDownOpened(step);
        });
        // A step's Axis picker (14640-14641): DeviceAxisIndexPicker_DropDownOpened
        // (6518-6551), which sets the step's SourcePickers.Axes. arg: the
        // step, as {"$ref": id}.
        Add(gw, typeof(PadViewModel), "DeviceAxisIndexPicker_DropDownOpened", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (StepOf(pad, a, ids) is MacroAction step)
                pad.SourcePickersPage?.DeviceAxisIndexPicker_DropDownOpened(step);
        });
    }

    /// <summary>The step an arg names as {"$ref": id}, when it is a step of
    /// one of the pad's macros. PadForge's page runs the handlers for the
    /// steps of the pad it shows, and the Device handler lists the devices
    /// of that pad's slot (PadPage.xaml.cs 6488).</summary>
    static MacroAction StepOf(PadViewModel pad, JsonElement a, ObjectIds ids)
    {
        if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("$ref", out var r)
            || ids.Find(r.GetInt64()) is not MacroAction step) return null;
        return pad.Macros.Any(m => m.Actions.Contains(step)) ? step : null;
    }
}
