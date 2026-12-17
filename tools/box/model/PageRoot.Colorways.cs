// The controller views' colorway pickers on the page's root. Both of
// PadForge's views write the pad's one colorway store through
// SetModelAppearance (PadViewModel.cs 7042-7059), the 3D view from its
// model's list and the 2D view from Controller2DColorways. The page's 3D
// view reads its list from the packed models (pack3d.py), which are built
// from the model classes the box does not compile. Its 2D view reads
// Controller2DColorways, which the box compiles, from Colorways2D here.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using BoxModel.Channel;
using PadForge.Models2D;
using PadForge.ViewModels;

namespace BoxModel;

public sealed partial class PageRoot
{
    public Colorways2DRoot Colorways2D { get; } = new();

    partial void ConfigureColorways(GraphWriter gw)
    {
        // A colorway picked in either view (AppearancePicker_SelectionChanged,
        // ControllerModel2DView.xaml.cs 259-268, ControllerModelView.xaml.cs
        // 329-338), and either view's reset, which picks the first
        // (ResetAppearance_Click, DialogSettingResets.cs 155 and 160): the
        // pad's SetModelAppearance with the view's family and the id of the
        // colorway picked in the view's list. arg: {"family", "id"}. An id
        // or a family that would split the store's "family=id" pairs is
        // passed by: no list of PadForge's holds one.
        Add(gw, typeof(PadViewModel), "AppearancePicker_SelectionChanged", (o, a, _) =>
        {
            string family = StringOf(a, "family"), id = StringOf(a, "id");
            if (StorePart(family) && StorePart(id)) ((PadViewModel)o).SetModelAppearance(family, id);
        });
    }

    static bool StorePart(string s) => !string.IsNullOrEmpty(s) && s.IndexOfAny(new[] { ',', '=' }) < 0;
}

/// <summary>The 2D view's colorway sets, for the page's 2D view, which
/// takes the set of the art folder it draws and the colorway the pad's
/// store names in it, as ControllerModel2DView does (EnsureModel and
/// BuildCanvas, ControllerModel2DView.xaml.cs 199-226 and 352-368). One
/// entry for each art folder under img/2DModels beside the page
/// (PageServer.AssetsRoot) that Controller2DColorways.For gives a set
/// (Controller2DColorways.cs 120-129).</summary>
public sealed class Colorways2DRoot
{
    static readonly Lazy<IReadOnlyList<Colorway2DFolder>> s_folders = new(Read);

    public IReadOnlyList<Colorway2DFolder> Folders => s_folders.Value;

    static IReadOnlyList<Colorway2DFolder> Read()
    {
        var folders = new List<Colorway2DFolder>();
        string root = PageServer.AssetsRoot;
        if (string.IsNullOrEmpty(root)) return folders;
        string art = Path.Combine(root, "img", "2DModels");
        if (!Directory.Exists(art)) return folders;
        foreach (string name in Directory.GetDirectories(art).Select(Path.GetFileName).OrderBy(n => n, StringComparer.Ordinal))
        {
            var (family, set) = Controller2DColorways.For(name);
            if (set != null) folders.Add(new Colorway2DFolder(name, family, set.Select(c => new Colorway2DChoice(c)).ToList()));
        }
        return folders;
    }
}

/// <summary>An art folder's set: the folder, the store's family key, and
/// the colorways in PadForge's order, the first the default.</summary>
public sealed class Colorway2DFolder
{
    public string Folder { get; }
    public string FamilyKey { get; }
    public IReadOnlyList<Colorway2DChoice> Set { get; }

    public Colorway2DFolder(string folder, string familyKey, IReadOnlyList<Colorway2DChoice> set)
    {
        Folder = folder;
        FamilyKey = familyKey;
        Set = set;
    }
}

/// <summary>A Colorway2D (Controller2DColorways.cs 14-23): its id, name
/// and base render, and its sprite swaps as [file, swap] pairs in file
/// order, since the channel writes no dictionary without logging a
/// problem (Graph.cs, Write).</summary>
public sealed class Colorway2DChoice
{
    public string Id { get; }
    public string Name { get; }
    public string BaseFile { get; }
    public IReadOnlyList<string[]> Overrides { get; }

    public Colorway2DChoice(Colorway2D c)
    {
        Id = c.Id;
        Name = c.Name;
        BaseFile = c.BaseFile;
        Overrides = c.Overrides.OrderBy(p => p.Key, StringComparer.Ordinal).Select(p => new[] { p.Key, p.Value }).ToList();
    }
}
