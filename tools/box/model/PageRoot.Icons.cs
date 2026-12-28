// The icon picker's calls on the page's root: a menu cell's Choose Icon and
// the Shift Layer window's icon button open PadForge's shared icon picker,
// which the pad holds while it is open (IconPicker.cs), and the page shows it
// and works it through the picker's members and calls.
using System;
using System.Linq;
using System.Text.Json;
using BoxModel.Channel;
using PadForge.Common;
using PadForge.ViewModels;
using PadForge.Views;

namespace BoxModel;

public sealed partial class PageRoot
{
    partial void ConfigureIcons(GraphWriter gw)
    {
        // The picker: its tabs, its categories and emojis, its packages and
        // its foot (IconPicker.cs), and none of the control's own members.
        // A category goes without its emojis, which the grid gives for the
        // category shown.
        gw.Only[typeof(IconPicker)] = IconPicker.PageMembers;
        gw.Only[typeof(IconPicker.CategoryChoice)] = new[] { "Category", "IsCurrent" };
        gw.Only[typeof(ShiftActivatorDialog.EmojiCategory)] = new[] { "Name", "DisplayName", "Glyph" };

        // A cell's Choose Icon (PadPage.xaml 17139): MenuCellChooseIcon_Click
        // (PadPage.xaml.cs 3244-3255) on the pad's own page, which opens the
        // picker for the cell. No arg.
        Add(gw, typeof(MenuCellItem), "MenuCellChooseIcon_Click", (o, _, _) =>
        {
            var cell = (MenuCellItem)o;
            var pad = _main.Pads.FirstOrDefault(p => p.Menus.Any(m => m.Cells.Contains(cell)));
            if (pad?.MenusPage == null) return;
            using (Popups.Arm(pad)) pad.MenusPage.MenuCellChooseIcon(cell);
        });
        // The Shift Layer window's icon button (ShiftActivatorDialog.xaml
        // 96-97 at 068605b91), which opens the picker for the layer's icon (1106-1115).
        // No arg.
        Add(gw, typeof(ShiftActivatorDialog), "IconPickerButton_Click", (o, _, _) =>
        {
            var dlg = (ShiftActivatorDialog)o;
            var pad = _main.Pads.FirstOrDefault(p => ReferenceEquals(p.ShiftDialog, dlg));
            if (pad == null) return;
            using (Popups.Arm(pad)) dlg.PickIcon();
        });

        // The tab switch (IconPicker.xaml 76-81). No arg.
        Add(gw, typeof(IconPicker), "EmojiTab_Checked", (o, _, _) => Picker(o, p => p.EmojiTab()));
        Add(gw, typeof(IconPicker), "ImagesTab_Checked", (o, _, _) => Picker(o, p => p.ImagesTab()));
        // A category's button (93-108). arg: {"index": its place in
        // EmojiCategoryBarItems}.
        Add(gw, typeof(IconPicker), "EmojiCategory_Checked", (o, a, _) =>
        {
            if (a.ValueKind == JsonValueKind.Object && a.TryGetProperty("index", out var i)
                && i.ValueKind == JsonValueKind.Number && i.TryGetInt32(out int index))
                Picker(o, p => p.Category(index));
        });
        // An emoji's button (113-131). arg: {"glyph": the emoji, as
        // EmojiGridItems gives it}.
        Add(gw, typeof(IconPicker), "Emoji_Click", (o, a, _) => Picker(o, p => p.Emoji(StringOf(a, "glyph"))));
        // A package entry's button (150-170). arg: {"reference": the entry's
        // Reference, as PackageGroupsItems gives it}.
        Add(gw, typeof(IconPicker), "Image_Click", (o, a, _) => Picker(o, p => p.Image(StringOf(a, "reference"))));
        // The foot's clear button (184). No arg.
        Add(gw, typeof(IconPicker), "Clear_Click", (o, _, _) => Picker(o, p => p.Clear()));
        // The foot's Browse Files (185-186). arg: { "tokens": [text] }, the
        // file the page posted, or no arg when the person picked none, which
        // answers the file dialog as canceled.
        Add(gw, typeof(IconPicker), "Browse_Click", (o, a, _) => Picker(o, p => BrowseIcon(p, a)));
        // A key in the picker (8). arg: {"key": "Escape"}. Another key does
        // nothing, as in PadForge.
        Add(gw, typeof(IconPicker), "Picker_PreviewKeyDown", (o, a, _) =>
        {
            if (StringOf(a, "key") == "Escape") Picker(o, p => p.Escape());
        });
        // A click outside the picker, which closes it (IconPicker.xaml.cs
        // 286). No arg.
        Add(gw, typeof(IconPicker), "Dismiss", (o, _, _) => Picker(o, p => p.Dismiss()));
    }

    /// <summary>Runs Browse Files with the file the page posted answering
    /// its dialog (BrowseFromDisk, IconPicker.xaml.cs 323-348). PadForge
    /// keeps an image and a package by its path, so the box keeps an image in
    /// <see cref="KeptFolder"/> and a package beside its program (Keep), as
    /// it keeps one Add Package takes (PageRoot.Packages.cs). PadForge stores
    /// the path from the program's folder. The dialog offers images and
    /// packages alone (Strings.resx 3640 at bb59658c8), so a file that is
    /// neither answers it as canceled. A copy PadForge did not take goes
    /// again: a package it did not register, which it answers with null
    /// (338-339).</summary>
    static void BrowseIcon(IconPicker picker, JsonElement a)
    {
        string upload = null;
        try
        {
            string path = null;
            bool made = false, package = false;
            if (Tokens(a) is { Count: > 0 } tokens && Transfers.TakeUpload(tokens[0], out upload))
            {
                package = upload.EndsWith(IconPackageManager.FileExtension, StringComparison.OrdinalIgnoreCase);
                if (package) path = Keep(upload, IconPackageManager.FileExtension, ProgramFolder, out made);
                else if (PictureKind(upload) is string kind) path = Keep(upload, kind, KeptFolder, out made);
            }
            if (path == null)
            {
                picker.Browse();
                return;
            }
            using var open = Transfers.ArmOpen(path);
            picker.Browse();
            bool taken = open.Used && (!package || IconPackageManager.Packages.Any(p =>
                string.Equals(IconPackageManager.ResolvePath(p.Path), path, StringComparison.OrdinalIgnoreCase)));
            if (made && !taken) TryDelete(path);
        }
        finally
        {
            if (upload != null) Transfers.Remove(upload);
        }
    }

    /// <summary>Runs a call on a picker whose popup is open, for its pad,
    /// then tells the page what the pad's Shift Layer window holds, since a
    /// pick there sets the window's icon (ShiftActivatorDialog.xaml.cs
    /// 1141-1150). A picker whose popup has closed takes no call: its
    /// buttons are gone.</summary>
    static void Picker(object target, Action<IconPicker> call)
    {
        var picker = (IconPicker)target;
        var pad = picker.HostPad;
        if (pad == null || picker.HostPopup?.IsOpen != true) return;
        using (Popups.Arm(pad)) call(picker);
        pad.ShiftDialog?.Changed();
    }
}
