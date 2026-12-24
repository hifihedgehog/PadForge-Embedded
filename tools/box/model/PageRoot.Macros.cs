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
        // (PadPage.xaml.cs 6672-6712) on the pad's page, which sets the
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
        // A step moved in the list of steps (PadPage.xaml 14255-14265). A
        // drop runs ActionsList_Drop (PadPage.xaml.cs 6926-6938 at bb59658c8), whose
        // Actions.Move puts the dragged step in the place of the step under
        // the pointer, and Alt+Up or Alt+Down runs MoveStep (6974-6981), the
        // same Move one place up or down. The page works out both places.
        // The box moves only when each is a place in the list and they
        // differ, the guards of both (6932-6935, 6978), and then picks
        // the moved step, as each handler sets the list's SelectedItem,
        // which is bound to SelectedAction (PadPage.xaml 14256). arg:
        // { "From": n, "To": n }.
        Add(gw, typeof(MacroItem), "Actions.Move", (o, a, _) =>
        {
            var macro = (MacroItem)o;
            var actions = macro.Actions;
            if (a.ValueKind != JsonValueKind.Object
                || !a.TryGetProperty("From", out var f) || f.ValueKind != JsonValueKind.Number || !f.TryGetInt32(out int from)
                || !a.TryGetProperty("To", out var t) || t.ValueKind != JsonValueKind.Number || !t.TryGetInt32(out int to))
                return;
            if (from < 0 || from >= actions.Count || to < 0 || to >= actions.Count || from == to) return;
            var moved = actions[from];
            actions.Move(from, to);
            macro.SelectedAction = moved;
        });
        // An input's remove in the trigger's line (InputChipRemove,
        // PadPage.xaml 148-155), which runs the input's RemoveCommand.
        // TriggerInputItems makes its items anew on every read
        // (MacroItem.cs 1556-1611), so one goes to the page without an id
        // and the page names it by its place in the list it was sent, its
        // words and the list's length. The box runs the command of the item
        // that stands there now, while its words or the length are still
        // those, so a list that changed meanwhile loses nothing it should
        // keep. The words alone do not do: a pad that connects after the
        // page read them gives its buttons their names (ButtonLabel,
        // MacroItem.cs 461-464), and PadForge raises no change for that.
        // arg: { "Index": n, "Label": text, "Count": n }.
        Add(gw, typeof(MacroItem), "TriggerInputItems.Remove", (o, a, _) =>
        {
            if (a.ValueKind != JsonValueKind.Object
                || !a.TryGetProperty("Index", out var i) || i.ValueKind != JsonValueKind.Number || !i.TryGetInt32(out int at)
                || !a.TryGetProperty("Count", out var c) || c.ValueKind != JsonValueKind.Number || !c.TryGetInt32(out int count)
                || !a.TryGetProperty("Label", out var l) || l.ValueKind != JsonValueKind.String || at < 0)
                return;
            var items = ((MacroItem)o).TriggerInputItems.ToList();
            if (at < items.Count && (items.Count == count || items[at].Label == l.GetString()))
                items[at].RemoveCommand.Execute(null);
        });
        // Add from List (PadPage.xaml 13723-13754): a pick runs
        // MacroTriggerPick_SelectionChanged (PadPage.xaml.cs 3375-3392 at bb59658c8), and
        // these are its lines from 3382 on. Its list is the slot's
        // SlotMacroTriggerChoices (PadViewModel.cs 1846), so the box takes
        // only one of those, of the slot whose macro this is. arg: the
        // choice, as {"$ref": id}.
        Add(gw, typeof(MacroItem), "MacroTriggerPick_SelectionChanged", (o, a, ids) =>
        {
            var macro = (MacroItem)o;
            if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("$ref", out var r)
                || r.ValueKind != JsonValueKind.Number || !r.TryGetInt64(out long id)
                || ids.Find(id) is not InputChoice choice) return;
            var pad = Pads.FirstOrDefault(p => p.Macros.Contains(macro));
            if (pad == null || !pad.SlotMacroTriggerChoices.Contains(choice)) return;
            if (!MacroItem.TryBuildTriggerEntry(choice, out var entry)) return;
            var entries = new List<MacroItem.TriggerInputEntry>(macro.GetTriggerInputEntries());
            foreach (var ex in entries)
                if (ex != null && ex.DeviceGuid == entry.DeviceGuid
                    && string.Equals(ex.Spec, entry.Spec, StringComparison.Ordinal))
                    return;
            entries.Add(entry);
            macro.SetTriggerInputEntries(entries);
        });
    }

    /// <summary>The step an arg names as {"$ref": id}, when it is a step of
    /// one of the pad's macros. PadForge's page runs the handlers for the
    /// steps of the pad it shows, and the Device handler lists the devices
    /// of that pad's slot (PadPage.xaml.cs 6688).</summary>
    static MacroAction StepOf(PadViewModel pad, JsonElement a, ObjectIds ids)
    {
        if (a.ValueKind != JsonValueKind.Object || !a.TryGetProperty("$ref", out var r)
            || ids.Find(r.GetInt64()) is not MacroAction step) return null;
        return pad.Macros.Any(m => m.Actions.Contains(step)) ? step : null;
    }
}
