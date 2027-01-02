// The controller shells on the page's root. A shell is a recipe that PadForge
// lays over a family's own model: a color for each region of the controller,
// and pictures seen from the front, from the back or in the atlas' own layout
// (Common/Shells/ShellDefinition.cs). On Windows PadForge paints the atlas as
// it loads the model (ShellComposer.cs). Here the page paints it, so each
// shell goes to the page as the recipe it is (ShellLook), and its pictures go
// by their addresses. The box decodes none of them, and it holds the pictures
// of the shells inside PadForge only while a page fetches one.
//
// PadForge calls a look of a controller a colorway, whether the model brings
// it or a shell does, and lists them as ColorwayChoices.cs orders them. The
// page finds one by the id a pad's store holds after its family's key
// ("XboxSeries=AstralPurple", PadViewModel.Model3DAppearances), so a card on
// Home, a profile's card and the controller's page all read this one list. The
// calls are a pad's, since the picker and its menu are one controller's
// (ColorwayMenu.xaml.cs).
using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using BoxModel.Channel;
using PadForge.Common.Shells;
using PadForge.Common.Themes;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    ShellsShown _shells = ShellsShown.None;

    // Whether the first list still has to come, and whether the user's list
    // changed meanwhile.
    bool _shellsWait = true, _shellsChanged;

    /// <summary>Every shell the page can draw, by family. A change of the
    /// user's list makes it anew and sends it whole, and a shell that did not
    /// change stays the object the page has.</summary>
    public ShellsShown Shells => _shells;

    /// <summary>The shell builder a picker has open, which the page shows, or
    /// null while none is.</summary>
    public ShellBuilderDialog ShellBuilder { get; private set; }

    partial void StartShells()
    {
        ShellCatalog.Changed += (_, _) => ShellsChanged();
        // A new language has its own words for the headings and the faults.
        PadForge.Resources.Strings.Strings.CultureChanged += ShellsChanged;
        // The first list reads every shell once, unless the start before kept
        // its looks, and that takes the box longer than its model's thread may
        // stand still. The page has no shells until it is there.
        _ = Task.Run(() =>
        {
            var first = ShellsShown.First(Environment.GetEnvironmentVariable("CACHE_DIRECTORY"));
            _core.Post(() =>
            {
                _shellsWait = false;
                _shells = _shellsChanged ? ShellsShown.Now(first) : first;
                Raise(nameof(Shells));
            });
        });
    }

    void ShellsChanged()
    {
        // PadForge tells of a file that changed on the disk on another
        // thread.
        if (!_core.Dispatcher.CheckAccess())
        {
            _core.Post(ShellsChanged);
            return;
        }
        if (_shellsWait)
        {
            _shellsChanged = true;
            return;
        }
        _shells = ShellsShown.Now(_shells);
        Raise(nameof(Shells));
    }

    partial void ConfigureShells(GraphWriter gw)
    {
        // Add Colorway... in a controller's picker, or files dropped on the
        // picture, with the files the page posted first, marked for an open
        // dialog (PageServer.OpenHeader). On Windows a file is listed where it
        // is. Here it is kept beside the program under the shell extension
        // (Keep), as an added theme is, and the copy goes again when PadForge
        // did not list it. PadForge picks the last one that is for this
        // controller and says in one notice what is wrong with the others
        // (ColorwayMenu.Add). arg: { "tokens": [text], "family": the key of
        // the family the picker shows }, or { "token": text, "family": key }
        // for one.
        Add(gw, typeof(PadViewModel), "AddShell_Click", (o, a, _) =>
        {
            string[] tokens = a.TryGetProperty("tokens", out var list) && list.ValueKind == JsonValueKind.Array
                ? list.EnumerateArray().Where(t => t.ValueKind == JsonValueKind.String).Select(t => t.GetString()).ToArray()
                : StringOf(a, "token") is string one ? [one] : [];
            if (ShellRegions.FamilyKey(StringOf(a, "family")) is string family) AddShells((PadViewModel)o, family, tokens);
        });
        // Remove of one of the user's files. It asks first, since the file
        // lies nowhere else, and then gives the pad its own look again
        // and takes the file off the list (RemovePicked) and off the card.
        // arg: { "family": key, "id": the colorway's Id }.
        Add(gw, typeof(PadViewModel), "RemoveShell_Click", (o, a, _) =>
        {
            if (StringOf(a, "id") is string id) RemoveShell((PadViewModel)o, id);
        });
        // Save a Copy... of any shell, whose file goes to the page that asked:
        // { "op": "transfer", "name": text, "url": text }. arg: { "family":
        // key, "id": the colorway's Id }.
        Add(gw, typeof(PadViewModel), "SaveShellCopy_Click", (_, a, _) =>
        {
            if (StringOf(a, "family") is string family && StringOf(a, "id") is string id) SaveShellCopy(family, id);
        });
        // New Colorway... opens the builder on a new shell, which starts from
        // the picked colorway when that is a shell itself, and Edit Colorway
        // and Rename open it on one of the user's files (Build). The shell
        // that Save lists is picked on the pad. arg: { "family": key, "id":
        // the picked colorway's Id }, for Rename with "atName": true.
        Add(gw, typeof(PadViewModel), "NewShell_Click", (o, a, _) =>
        {
            if (ShellRegions.FamilyKey(StringOf(a, "family")) is string family)
                OpenShellBuilder((PadViewModel)o, ShellDraft.New(family, PadForge.Resources.Strings.Strings.Instance.ColorwayBuilder_DefaultName, Usable(family, a)), atName: true);
        });
        Add(gw, typeof(PadViewModel), "EditShell_Click", (o, a, _) =>
        {
            if (ShellCatalog.IsUserId(StringOf(a, "id")) && Usable(StringOf(a, "family"), a) is { } file)
                OpenShellBuilder((PadViewModel)o, ShellDraft.Open(file), a.TryGetProperty("atName", out var at) && at.ValueKind == JsonValueKind.True);
        });
        static ShellDefinition Usable(string family, JsonElement a) => StringOf(a, "id") is { Length: > 0 } id ? ShellCatalog.Usable(family, id) : null;

        // The builder, which the page shows from ShellBuilder.
        gw.Only[typeof(ShellBuilderDialog)] = ShellBuilderDialog.PageMembers;
        void On(string name, Action<ShellBuilderDialog> press) => Add(gw, typeof(ShellBuilderDialog), name, (o, _, _) => press((ShellBuilderDialog)o));
        void OnRow(string name, Action<ShellBuilderDialog, int> press) => Add(gw, typeof(ShellBuilderDialog), name, (o, a, _) =>
        {
            if (IndexOf(a) is int i) press((ShellBuilderDialog)o, i);
        });
        void OnFile(string name, Action<ShellBuilderDialog, string> press) =>
            Add(gw, typeof(ShellBuilderDialog), name, (o, a, _) => Picked(a, path => press((ShellBuilderDialog)o, path)));
        // A color's swatch, which opens the picker on it and closes it again,
        // its box as it is typed in and as it loses the focus, and its reset,
        // which gives the part the family's own look back. arg: { "Index": n },
        // and { "Index": n, "Text": text } for the box. The four letters have
        // a swatch each and one reset, without an arg.
        OnRow("Swatch_Click", (d, i) => d.SwatchClick(i));
        OnRow("LetterSwatch_Click", (d, i) => d.LetterSwatchClick(i));
        On("ResetLetters_Click", d => d.ResetLetters());
        Add(gw, typeof(ShellBuilderDialog), "Hex_TextChanged", (o, a, _) =>
        {
            if (IndexOf(a) is int i && StringOf(a, "Text") is string text) ((ShellBuilderDialog)o).HexText(i, text);
        });
        OnRow("Hex_LostFocus", (d, i) => d.HexLostFocus(i));
        OnRow("ResetColor_Click", (d, i) => d.ResetColor(i));
        On("ResetGloss_Click", d => d.ResetGloss());
        // The three pictures: From a File..., with the file the page posted
        // first, and No Picture. arg of the first three: { "token": text }.
        OnFile("FrontFile_Click", (d, path) => d.FrontFile(path));
        OnFile("BackFile_Click", (d, path) => d.BackFile(path));
        OnFile("LayoutFile_Click", (d, path) => d.LayoutFile(path));
        On("NoFront_Click", d => d.NoFront());
        On("NoBack_Click", d => d.NoBack());
        On("NoLayout_Click", d => d.NoLayout());
        // Whether a picture lies on a part. arg: { "Index": the part's place
        // in FrontOnRows or BackOnRows }.
        OnRow("FrontOn_Click", (d, i) => d.FrontOn(i));
        OnRow("BackOn_Click", (d, i) => d.BackOn(i));
        // A reset beside one of a picture's settings. arg: { "Name": "Size",
        // "OffsetX", "OffsetY", "Turn" or "Covers" }.
        Add(gw, typeof(ShellBuilderDialog), "ResetFrontPlacement_Click", (o, a, _) => ((ShellBuilderDialog)o).ResetFront(StringOf(a, "Name")));
        Add(gw, typeof(ShellBuilderDialog), "ResetBackPlacement_Click", (o, a, _) => ((ShellBuilderDialog)o).ResetBack(StringOf(a, "Name")));
        // Save Template..., whose picture goes to the page that asked as a
        // copy does. No arg.
        On("Template_Click", d => d.Template(Connection.Current));
        // Save and Use, and Enter. Save As..., which writes another file and
        // stays open on it. Cancel, Escape and the close button, which ask
        // when something is not saved. No arg.
        On("SaveButton_Click", d => d.Save());
        On("SaveAsButton_Click", d => d.SaveAs());
        On("Cancel", d => d.Cancel());
    }

    void OpenShellBuilder(PadViewModel pad, ShellDraft draft, bool atName)
    {
        ShellBuilder?.Close();
        var dialog = new ShellBuilderDialog(draft, atName, _main.Settings, _core.Dispatcher);
        dialog.Closed += (_, _) =>
        {
            ShellBuilder = null;
            Raise(nameof(ShellBuilder));
            if (dialog.Used != null) pad.SetModelAppearance(dialog.Used.Family, dialog.Used.Id);
        };
        ShellBuilder = dialog;
        Raise(nameof(ShellBuilder));
    }

    void AddShells(PadViewModel pad, string family, string[] tokens)
    {
        var uploads = new List<string>();
        var kept = new List<(string Path, bool Made)>();
        try
        {
            foreach (string token in tokens)
            {
                if (!Transfers.TakeUpload(token, out string upload)) continue;
                uploads.Add(upload);
                if (Keep(upload, ShellFile.Extension, ProgramFolder, out bool made) is string path) kept.Add((path, made));
            }
            if (kept.Count > 0) new PadForge.Views.Controls.ColorwayMenu(_main.Settings).Add(kept.Select(k => k.Path).ToArray(), family, pad);
        }
        finally
        {
            foreach (var (path, made) in kept)
                if (made) DropShell(path);
            foreach (string upload in uploads) Transfers.Remove(upload);
        }
    }

    void RemoveShell(PadViewModel pad, string id)
    {
        var shell = ShellCatalog.IsUserId(id) ? UserShells.Find(id) : null;
        if (shell == null) return;
        string file = shell.Path;
        void Remove()
        {
            if (string.Equals(pad.GetModelAppearance(shell.Family), shell.Id, StringComparison.OrdinalIgnoreCase)) pad.SetModelAppearance(shell.Family, null);
            UserShells.Unregister(shell.Id);
        }
        // A file that is gone has nothing to lose.
        if (!File.Exists(file))
        {
            Remove();
            return;
        }
        var s = PadForge.Resources.Strings.Strings.Instance;
        _main.Settings.ShowConfirmDialog(ConfirmDialog.Open(
            string.Format(CultureInfo.CurrentCulture, s.Profiles_DeleteConfirmTitle_Format, shell.Name), null, s.Common_Delete), () =>
        {
            Remove();
            DropShell(file);
        });
    }

    static void SaveShellCopy(string family, string id)
    {
        if (PadForge.Views.Controls.ColorwayMenu.CopyOf(family, id) is not { } copy) return;
        string name = PadForge.Views.Controls.ColorwayMenu.FileNameOf(ShellCatalog.Usable(family, id).Name);
        if (Transfers.OfferBytes(copy, name) is not string token) return;
        Connection.Current?.Tell("transfer", w =>
        {
            w.WriteString("name", name);
            w.WriteString("url", PageServer.TransferPath + token);
        });
    }

    /// <summary>Deletes a shell file that no entry lists. Only one that lies
    /// beside the settings, as every shell the page added or built
    /// does.</summary>
    internal static void DropShell(string path)
    {
        if (string.Equals(Path.GetDirectoryName(Path.GetFullPath(path)), Path.TrimEndingDirectorySeparator(Path.GetFullPath(ProgramFolder)), StringComparison.Ordinal)
            && !UserShells.SaveRegistry().Any(f => string.Equals(ListedPath(f.Path), Path.GetFullPath(path), StringComparison.Ordinal))) TryDelete(path);
    }
}

/// <summary>The colorways as the page lists them, for each family PadForge
/// has a model of, in the order of ShellRegions.Families.</summary>
public sealed class ShellsShown
{
    public IReadOnlyList<ShellFamily> Families { get; private init; }

    /// <summary>What the 2D view offers for each folder of its art that has
    /// colorways. A pad can wear one that only the 3D view shows, which the
    /// page puts in its place among them.</summary>
    public IReadOnlyList<ShellArtFolder> Drawn { get; private init; }

    /// <summary>The list before the first one is read.</summary>
    internal static readonly ShellsShown None = new() { Families = [], Drawn = [] };

    // The colorways by what they were made from: the family and the id of a
    // look inside PadForge, which never changes, with the art's folder for
    // the 2D view, and of a user's file the shell read from it, since PadForge
    // reads a file into a new one each time.
    readonly Dictionary<object, ShellChoice> _made = new();

    /// <summary>The list as it is now. A colorway of the list before stays
    /// when nothing of it changed. Any thread may make one.</summary>
    internal static ShellsShown Now(ShellsShown before) => Now(before, ColorwayChoices.For, Find);

    // A look the model brings itself comes before a shell of its name.
    static ShellDefinition Find(string family, string id) =>
        PadForge.Models3D.ControllerModelBase.HasOwnAppearance(family, id) ? null : ShellCatalog.Find(family, id);

    /// <summary>The list at the program's start. The looks of the shells inside
    /// PadForge come from the file that the start before left in the folder. A
    /// start without one reads every shell and leaves it there.</summary>
    internal static ShellsShown First(string folder)
    {
        string file = string.IsNullOrEmpty(folder) ? null : Path.Combine(folder, KeptLooks.Name);
        bool read = false;
        var first = Now(None, ColorwayChoices.For, (family, id) =>
        {
            var shell = Find(family, id);
            if (shell != null && !ShellCatalog.IsUserId(id)) read = true;
            return shell;
        }, KeptLooks.Read(file));
        if (!read) return first;
        KeptLooks.Write(file, first.Families);
        // The shells with their pictures were 250 MB. .NET would keep what it
        // took for them until much later.
        GC.Collect(GC.MaxGeneration, GCCollectionMode.Forced, blocking: false);
        return first;
    }

    internal static ShellsShown Now(ShellsShown before, Func<string, IEnumerable<ColorwayChoice>> choices, Func<string, string, ShellDefinition> find,
        IReadOnlyDictionary<string, KeptLook> looks = null)
    {
        var families = new List<ShellFamily>();
        var drawn = new List<ShellArtFolder>();
        var shown = new ShellsShown { Families = families, Drawn = drawn };
        var pictures = new Dictionary<string, Func<byte[]>>(StringComparer.Ordinal);
        foreach (string family in ShellRegions.Families)
        {
            var list = new List<ShellChoice>();
            foreach (var c in choices(family))
            {
                var file = c.IsFile ? find(family, c.Id) : null;
                object key = file ?? (object)(family, c.Id);
                bool known = before._made.TryGetValue(key, out var was);
                ShellLook Look()
                {
                    if (file == null && looks != null && looks.TryGetValue(KeptLooks.KeyOf(family, c.Id), out var kept)) return ShellLook.Of(kept, () => find(family, c.Id));
                    if (c.Fault != ShellFault.None || (file ?? find(family, c.Id)) is not { Fault: ShellFault.None } shell) return null;
                    return ShellLook.Of(shell, file != null ? null : () => find(family, c.Id));
                }
                var now = shown.Keep(key, known ? was : null, new ShellChoice(c.Id, c.Name, c.Kind.ToString(), c.Group, c.Note, TipOf(c, file), c.IsFile, c.IsOwn, known ? was.Look : Look()));
                now.Look?.OfferTo(pictures);
                list.Add(now);
            }
            families.Add(new ShellFamily(family, list));
        }
        foreach (var art in Colorways2DRoot.Art)
            drawn.Add(new ShellArtFolder(art.Folder, ColorwayChoices.For2D(art.FamilyKey, art.Folder, null).Select(c =>
            {
                object key = (art.Folder, art.FamilyKey, c.Id);
                return shown.Keep(key, before._made.GetValueOrDefault(key), new ShellChoice(c.Id, c.Name, c.Kind.ToString(), c.Group, c.Note, c.Tip, false, c.IsOwn, null));
            }).ToList()));
        OfferedShellPictures.Offer(pictures);
        return shown;
    }

    // The line the page has, when nothing of it changed.
    ShellChoice Keep(object key, ShellChoice was, ShellChoice now) => _made[key] = was == now ? was : now;

    // PadForge's tip, but for a file whose maker wrote nothing into it: there
    // it is the file's path, and the box keeps such a file beside its
    // settings, where nobody opens a folder.
    static string TipOf(ColorwayChoice choice, ShellDefinition file) => file != null && choice.Tip == file.Path ? null : choice.Tip;
}

/// <summary>A family's colorways, under its key in a pad's store.</summary>
public sealed record ShellFamily(string Family, IReadOnlyList<ShellChoice> Choices);

/// <summary>The colorways that one folder of the 2D view's art
/// has.</summary>
public sealed record ShellArtFolder(string Folder, IReadOnlyList<ShellChoice> Choices);

/// <summary>One colorway as the picker lists it (ColorwayChoice). The Id is
/// what a pad's store holds after its family's key. The Kind is Colors,
/// Editions or Yours, and the Group has the words of the heading it stands
/// under. The Note says why a file cannot be shown, or is null, and the Tip
/// tells the colorway's story, or is null where there is none. IsOwn marks the
/// look the controller has without a choice, which can stand anywhere in the
/// list. The Look is what the page paints, and null for a look the model
/// brings itself and for a file that cannot be shown.</summary>
public sealed record ShellChoice(string Id, string Name, string Kind, string Group, string Note, string Tip, bool IsFile, bool IsOwn, ShellLook Look);

/// <summary>What the page paints over a family's own look: PadForge's recipe
/// with its names worked out. The key names all of it, so two looks with one
/// key are painted alike, and the page keeps a painted atlas by it.</summary>
public sealed class ShellLook
{
    /// <summary>The first 16 digits of the SHA-256 of everything else
    /// here.</summary>
    public string Key { get; private init; }

    /// <summary>How much the shell shines, 0 to 1.</summary>
    public double Gloss { get; private init; }

    /// <summary>The number and the color of each region that has a color, a
    /// pair each, as ShellRegions.ColorOf gives it: a letter without a color
    /// of its own has the one for all letters.</summary>
    public IReadOnlyList<object[]> Colors { get; private init; }

    public ShellSide Front { get; private init; }
    public ShellSide Back { get; private init; }

    /// <summary>The address of the picture in the atlas' own layout, or
    /// null.</summary>
    public string Layout { get; private init; }

    /// <summary>The address of the picture that takes the place of the
    /// family's signs, or null.</summary>
    public string Signs { get; private init; }

    // The pictures by their key.
    readonly List<(string Key, Func<byte[]> Read)> _pictures = new();

    /// <summary>The look of a shell. again reads the shell anew when a page
    /// fetches one of its pictures, so that they need not be held. Without it
    /// the look holds them, as the user's list does.</summary>
    internal static ShellLook Of(ShellDefinition shell, Func<ShellDefinition> again = null)
    {
        // PadForge puts nothing on for a shell with a picture it cannot read
        // (ShellLook.cs, Make), and the controller shows its own look.
        if (new[] { shell.Front?.Bytes, shell.Back?.Bytes, shell.LayoutBytes, shell.SignsBytes }.Any(b => b != null && OfferedShellPictures.KeyOf(b) == null))
            shell = new ShellDefinition { Family = shell.Family };
        var pictures = new List<(string, Func<byte[]>)>();
        string Url(Func<ShellDefinition, byte[]> of)
        {
            byte[] bytes = of(shell);
            if (OfferedShellPictures.KeyOf(bytes) is not string key) return null;
            pictures.Add((key, again == null ? Held(bytes) : Anew(again, of)));
            return PageServer.ShellPicturePath + key;
        }
        ShellSide Side(Func<ShellDefinition, ShellPicture> of)
        {
            // A picture on no region covers nothing.
            int[] on = of(shell)?.On.Select(ShellRegions.IndexOf).Where(n => n > 0).Distinct().Order().ToArray() ?? [];
            return on.Length > 0 && Url(s => of(s)?.Bytes) is string url ? new ShellSide(url, on) : null;
        }
        var colors = Enumerable.Range(1, ShellRegions.Names.Length - 1)
            .Select(region => (Region: region, Color: ShellRegions.ColorOf(shell, region)))
            .Where(c => c.Color != null).Select(c => new object[] { c.Region, ThemeColor.Format(c.Color.Value) }).ToList();
        var front = Side(s => s.Front);
        var back = Side(s => s.Back);
        string layout = Url(s => s.LayoutBytes), signs = Url(s => s.SignsBytes);
        var all = new StringBuilder(shell.Gloss.ToString("R", CultureInfo.InvariantCulture));
        foreach (var c in colors) all.Append(CultureInfo.InvariantCulture, $" {c[0]}={c[1]}");
        foreach (var side in new[] { front, back }) all.Append('|').Append(side?.Url).Append(' ').AppendJoin(',', side?.On ?? []);
        all.Append('|').Append(layout).Append('|').Append(signs);
        var look = new ShellLook
        {
            Key = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(all.ToString()))).ToLowerInvariant()[..16],
            Gloss = shell.Gloss,
            Colors = colors,
            Front = front,
            Back = back,
            Layout = layout,
            Signs = signs,
        };
        look._pictures.AddRange(pictures);
        return look;
    }

    /// <summary>The look as a file had it. again reads the shell anew when a
    /// page fetches one of its pictures.</summary>
    internal static ShellLook Of(KeptLook kept, Func<ShellDefinition> again)
    {
        var look = new ShellLook
        {
            Key = kept.Key,
            Gloss = kept.Gloss,
            Colors = kept.Regions.Zip(kept.Colors, (region, color) => new object[] { region, color }).ToList(),
            Front = kept.Front,
            Back = kept.Back,
            Layout = kept.Layout,
            Signs = kept.Signs,
        };
        void Has(string url, Func<ShellDefinition, byte[]> of)
        {
            if (url != null) look._pictures.Add((url[PageServer.ShellPicturePath.Length..], Anew(again, of)));
        }
        Has(look.Front?.Url, s => s.Front?.Bytes);
        Has(look.Back?.Url, s => s.Back?.Bytes);
        Has(look.Layout, s => s.LayoutBytes);
        Has(look.Signs, s => s.SignsBytes);
        return look;
    }

    /// <summary>The look for the file, without its pictures.</summary>
    internal KeptLook Keep() => new(Key, Gloss, Colors.Select(c => (int)c[0]).ToArray(), Colors.Select(c => (string)c[1]).ToArray(), Front, Back, Layout, Signs);

    // Each of the two is made in a method of its own. A lambda keeps all that
    // another one beside it uses, so in Of both would hold the shell with its
    // pictures.
    static Func<byte[]> Held(byte[] bytes) => () => bytes;
    static Func<byte[]> Anew(Func<ShellDefinition> again, Func<ShellDefinition, byte[]> of) => () => again() is { } read ? of(read) : null;

    /// <summary>Adds the look's pictures to those the page server gives
    /// out.</summary>
    internal void OfferTo(Dictionary<string, Func<byte[]>> pictures)
    {
        foreach (var (key, read) in _pictures) pictures[key] = read;
    }
}

/// <summary>A look as the file of <see cref="KeptLooks"/> has it.</summary>
sealed record KeptLook(string Key, double Gloss, int[] Regions, string[] Colors, ShellSide Front, ShellSide Back, string Layout, string Signs);

/// <summary>The looks of the shells inside PadForge in a file, from one start
/// to the next. To make them anew takes a Raspberry Pi 400 a second and a half
/// of its processor, and 250 MB go through its memory. They change with the
/// program alone, so the file says which build it is of, and no other one reads
/// it.</summary>
static class KeptLooks
{
    internal const string Name = "colorways.json";

    sealed record Saved(Guid Build, Dictionary<string, KeptLook> Looks);

    // The compiler makes this number from all that is in the program, its
    // shells included.
    static Guid Build => typeof(ShellCatalog).Module.ModuleVersionId;

    internal static string KeyOf(string family, string id) => family + "." + id;

    /// <summary>The looks, or null when this build left none
    /// there.</summary>
    internal static IReadOnlyDictionary<string, KeptLook> Read(string file)
    {
        if (file == null) return null;
        try { return JsonSerializer.Deserialize<Saved>(File.ReadAllBytes(file)) is { Looks: { } looks } saved && saved.Build == Build ? looks : null; }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { return null; }
    }

    /// <summary>Keeps them for the next start. A folder that takes no file
    /// leaves that start to read the shells again.</summary>
    internal static void Write(string file, IEnumerable<ShellFamily> families)
    {
        if (file == null) return;
        var looks = families.SelectMany(f => f.Choices.Where(c => !c.IsFile && c.Look != null).Select(c => (Key: KeyOf(f.Family, c.Id), c.Look))).ToDictionary(c => c.Key, c => c.Look.Keep());
        try
        {
            File.WriteAllBytes(file + ".new", JsonSerializer.SerializeToUtf8Bytes(new Saved(Build, looks)));
            File.Move(file + ".new", file, overwrite: true);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}

/// <summary>A picture laid on from the front or from the back: its address,
/// and the numbers of the regions it covers.</summary>
public sealed record ShellSide(string Url, int[] On);

/// <summary>The shells' pictures by a key made from their bytes, which the page
/// server gives an admitted page (PageServer.ShellPicturePath). They are
/// offered each time the list of shells or the builder's own shell changes, and
/// the server's threads read them.</summary>
static class OfferedShellPictures
{
    static readonly ConditionalWeakTable<byte[], string> s_keys = new();
    static volatile IReadOnlyDictionary<string, Func<byte[]>> s_offered = new Dictionary<string, Func<byte[]>>(), s_built = s_offered;

    /// <summary>A picture's key, or null for bytes no browser takes for a
    /// picture.</summary>
    internal static string KeyOf(byte[] bytes) => ThemePictures.TypeOf(bytes) == null ? null
        : s_keys.GetValue(bytes, b => Convert.ToHexString(SHA256.HashData(b)).ToLowerInvariant());

    internal static void Offer(IReadOnlyDictionary<string, Func<byte[]>> pictures) => s_offered = pictures;

    /// <summary>Offers the pictures of the shell the builder works on, kept
    /// apart, so the list of shells, made again meanwhile, does not take them
    /// away.</summary>
    internal static void OfferBuilt(IReadOnlyDictionary<string, Func<byte[]>> pictures) => s_built = pictures;

    internal static bool TryGet(string key, out byte[] bytes, out string type)
    {
        bytes = s_offered.TryGetValue(key, out var read) || s_built.TryGetValue(key, out read) ? read() : null;
        type = ThemePictures.TypeOf(bytes);
        return type != null;
    }
}
