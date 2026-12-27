// The Source picker's Preview of a mouse family (PadPage.xaml 761-809,
// PadPage.xaml.cs 5970-5990). The page draws the picker's entries and
// PadForge's MouseFamilyPreview runs on the box, where it reads the box's
// own mouse (MouseFamilyPreview.cs, RawInputListener on the box's Raw Input
// reader). The page reads the preview's pinned entry, value and words.
using System.Linq;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    /// <summary>MouseFamilyPreview.Instance, which the Source picker's
    /// entries bind as a static for the gauge's arc and words (PadPage.xaml
    /// 776-786).</summary>
    public MouseFamilyPreview MouseFamilyPreview => PadForge.ViewModels.MouseFamilyPreview.Instance;

    partial void ConfigureMousePreview(GraphWriter gw)
    {
        // The entry Preview pins, which shows the gauge in place of its
        // Preview (IsPreviewing, PadPage.xaml 804-807), and what the gauge
        // shows: the value the arc is drawn from (Arc is ArcOf(Value),
        // MouseFamilyPreview.cs 96-99 and 287-306 at 068605b91) and the words under it
        // (87-94).
        gw.Only[typeof(MouseFamilyPreview)] = new[] { "Pinned", "Value", "Caption" };
        // A Preview in the Source picker's open list: MousePreview_Click
        // (PadPage.xaml.cs 5970-5986) pins the entry's family with the line
        // the picker belongs to, the picker's DataContext, and the page's
        // slot. arg: the entry as {"$ref": id} and its line as
        // { "line": {"$ref": id} }, a row of the pad's or one of a row's
        // extra sources. The entry is one of the row's inputs, the picker's
        // list (PadPage.xaml 1367, AvailableInputs).
        Add(gw, typeof(PadViewModel), "MousePreview_Click", (o, a, ids) =>
        {
            var pad = (PadViewModel)o;
            if (a.ValueKind != JsonValueKind.Object
                || !a.TryGetProperty("$ref", out var c) || c.ValueKind != JsonValueKind.Number
                || ids.Find(c.GetInt64()) is not InputChoice choice
                || !a.TryGetProperty("line", out var l) || l.ValueKind != JsonValueKind.Object
                || !l.TryGetProperty("$ref", out var lr) || lr.ValueKind != JsonValueKind.Number)
                return;
            object line = ids.Find(lr.GetInt64());
            MappingItem row = line as MappingItem
                ?? (line is MappingSourceItem extra ? pad.Mappings.FirstOrDefault(m => m.ExtraSources.Contains(extra)) : null);
            if (row == null || !pad.Mappings.Contains(row) || !row.AvailableInputs.Contains(choice)) return;
            PadForge.ViewModels.MouseFamilyPreview.Instance.PinCommand.Execute(new object[] { choice, line, pad.PadIndex });
        });
        // The Source picker's list closed: SourcePicker_DropDownClosed
        // (5692-5694) stops a Preview. No arg.
        Add(gw, typeof(PadViewModel), "SourcePicker_DropDownClosed",
            (_, _, _) => PadForge.ViewModels.MouseFamilyPreview.Instance.Stop());
    }
}
