// Controller Presets: PadForge's ManageProfilesDialog
// (Views/ManageProfilesDialog.xaml and ManageProfilesDialog.xaml.cs,
// ac1b8cc8a), which the Extended card's Controller Presets... opens
// (PadPage.xaml 4438-4441, PadPage.xaml.cs 5809-5834,
// pages/pad-mappings.js). Main.Settings.ManageProfilesDialog holds it until
// it closes, when it goes back to null (model/ManagePresets.cs). The box
// runs the dialog's own handlers: the page draws the dialog from the
// members the box sends and sends each click as a call, and the box sends
// each member a handler changed, after the call or after an import's last
// await.
//
// BoxDialogWindow (pages/profiles.js) draws the window, not wide and
// with no X (DialogWindow.cs 29-32). While it is open the box refuses
// every set and call outside it, and while Delete's confirm is up, every
// call but the confirm's, which pages/pad-shift.js draws over it.
//
// The part for a connected controller (109-120) lists the box's own HID
// devices (model/shims/BoundaryHidExtract.cs). Not ported: the arrow keys
// in the list of presets. WPF moves the focus by where the rows and their
// buttons stand (ItemsControl.cs 1919-2143, KeyboardNavigation.cs
// 2595-2954), which can put it on a row's own button.
(function (global) {
    "use strict";

    var S = global.BoxShell;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, ac1b8cc8a, line by
    // key) that the dialog's markup names. The status line and each row's
    // words come from the box.
    var W = BoxWords({
        ManageProfiles_Title: "Controller Presets", // 2254
        ManageProfiles_Description: "Add a preset for a controller PadForge does not ship, from a file or from the controller itself.", // 2255
        ManageProfiles_Imported: "Imported", // 2256
        ManageProfiles_ImportFromDevice: "Import from a Connected Device", // 2257
        ManageProfiles_Export: "Export\u2026", // 2258
        ManageProfiles_Delete: "Delete", // 2259
        ManageProfiles_ImportFromFile: "Import from File\u2026", // 2266
        ImportFromDevice_Import: "Import", // 2275
        Common_Close: "Close" // 4674
    });

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }
    function refresh(e) { if (global.BoxUI && global.BoxUI.refresh) global.BoxUI.refresh(e); }
    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }

    // Whether a key was the input the page took last, which WPF reads as
    // the InputManager's MostRecentInputDevice for the focus visual
    // (KeyboardNavigation.cs 832-847): a key going down or up makes it the
    // keyboard, a mouse button or the wheel the mouse (KeyboardDevice.cs
    // 730 and 746, MouseDevice.cs 1721, 1757 and 1765).
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    // The dialog drawn now, or null.
    var shown = null;

    // A call on the dialog, while it is the one drawn and the box offers
    // the call.
    function call(v, name, arg) {
        if (shown !== v || !v.src.has(v.obj, name)) return;
        v.src.invoke(v.obj, name, arg);
    }

    // -- The list --

    // The list's one stop for Tab (TabNavigation Once, ListBox.cs 62): the
    // row that had the focus last, the first at the start. A row is a group
    // of its own for Tab (TabNavigation Local, ListBoxItem.cs 46), so Tab
    // goes from the row to its Export and its Delete, and then past the
    // list, and Shift+Tab into the list comes to the stop's Delete
    // (KeyboardNavigation.cs, GetNextTab and GetPrevTab). Another row's
    // buttons take no Tab.
    function drawStop(v) {
        var stop = v.rows.indexOf(v.stop) >= 0 ? v.stop : v.rows[0] || null;
        v.stop = stop;
        v.rows.forEach(function (r) {
            var on = r === stop && v.enabled;
            r.node.tabIndex = on ? 0 : -1;
            r.buttons.forEach(function (b) { b.tabIndex = on ? 0 : -1; });
        });
    }

    function rowOf(v, target) {
        for (var i = 0; i < v.rows.length; i++) if (v.rows[i].node.contains(target)) return v.rows[i];
        return null;
    }

    // A row (57-96 on PresetRow, 19-21): read by its preset's name. Its
    // words, 12 before its buttons: the name, the id under it, and why
    // HIDMaestro left the preset out of the pickers, gone when it did not
    // (68-85). Export and Delete name the row's preset to the box, as their
    // Tag is the row (89 and 95). Delete asks first, as the pad's confirm.
    function rowNode(v, item) {
        var node = h("div", "mp-row");
        node.setAttribute("role", "listitem");
        node.setAttribute("aria-label", str(item.Name));
        var words = el("div", "mp-words", null, node);
        el("div", "mp-name", str(item.Name), words);
        el("div", "mp-id", str(item.Id), words);
        var why = str(item.Problem);
        el("div", "mp-problem", why, words).hidden = !why;
        var exp = button("mp-small", W.ManageProfiles_Export);
        exp.addEventListener("click", function () { call(v, "ExportRow_Click", item); });
        var del = button("mp-small danger", W.ManageProfiles_Delete);
        del.addEventListener("click", function () {
            v.deleting = str(item.Id);
            call(v, "DeleteRow_Click", item);
        });
        node.appendChild(exp);
        node.appendChild(del);
        return { node: node, item: item, buttons: [exp, del] };
    }

    // ImportedList's rows (RefreshImportedList, 135-140), which the box
    // makes anew each time it fills the list, so the rows go and come
    // whole. A Delete that went through takes the focus to Import from
    // File, as its handler does (184), once the confirm over the dialog has
    // gone.
    function drawRows(v) {
        v.scroll.textContent = "";
        v.rows = [];
        list(v.obj.ImportedListItems).forEach(function (item) {
            if (!known(item)) return;
            var r = rowNode(v, item);
            v.scroll.appendChild(r.node);
            v.rows.push(r);
        });
        drawEnabled(v);
        if (v.deleting === null) return;
        var id = v.deleting;
        v.deleting = null;
        if (v.rows.some(function (r) { return str(r.item.Id) === id; })) return;
        global.setTimeout(function () {
            if (shown === v && v.importButton.isConnected && !v.importButton.disabled) v.importButton.focus({ preventScroll: true });
        }, 0);
    }

    // While an import runs, the list and its rows' buttons take no click
    // (SetBusy, 121).
    function drawEnabled(v) {
        v.enabled = v.obj.ImportedListIsEnabled !== false;
        v.scroll.setAttribute("aria-disabled", v.enabled ? "false" : "true");
        v.rows.forEach(function (r) {
            r.buttons.forEach(function (b) { b.disabled = !v.enabled; });
        });
        drawStop(v);
    }

    // Home, End, Page Up, Page Down and the text search are the shared list's
    // (controls/controls.js, listKeys). The search reads the preset's name,
    // the row's ToString (ManageProfilesDialog.xaml.cs 30).
    //
    // The keys and presses the rows take: a press on a row away from its
    // buttons gives the row the focus (ListBoxItem.cs 241-274), and the row
    // or the button with the focus makes its row the stop. The theme's
    // focus visual shows on a row the keyboard brought the focus to
    // (Aero2.NormalColor.xaml 2240-2248, pages/profiles.css).
    function listInput(v) {
        global.BoxUI.listKeys(v.scroll, {
            on: function () { return v.enabled; },
            rows: function () { return v.rows.map(function (r) { return r.node; }); },
            words: function (i) { return str(v.rows[i].item.Name); },
            go: function (i) { v.rows[i].node.focus({ preventScroll: true }); }
        });
        v.scroll.addEventListener("mousedown", function (e) {
            if (e.button !== 0 && e.button !== 2) return;
            var r = rowOf(v, e.target);
            if (!r || !v.enabled || e.target.closest("button")) return;
            e.preventDefault();
            v.stop = r;
            drawStop(v);
            r.node.focus({ preventScroll: true });
        });
        v.scroll.addEventListener("focusin", function (e) {
            var r = rowOf(v, e.target);
            if (!r) return;
            v.stop = r;
            drawStop(v);
            r.node.classList.toggle("kb", keyLast && e.target === r.node);
            if (e.target === r.node) r.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        v.scroll.addEventListener("focusout", function (e) {
            var r = rowOf(v, e.target);
            if (r) r.node.classList.remove("kb");
        });
        v.scroll.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }

    // -- Import from File --

    // Import from File... (104-106): the computer's own file picker, which
    // offers the preset's kind first and every file after it, as the
    // dialog's filter does (190-196), then the file to the box at
    // /transfer/ marked for an open dialog, and its token to
    // ImportFromFileButton_Click, which reads it as the file the dialog
    // picked. WPF's file dialog holds the window until it closes, so a
    // second press waits for the first file to reach the box.
    function importFromFile(v) {
        if (shown !== v || v.uploading || v.importButton.disabled) return;
        var input = h("input");
        input.type = "file";
        input.accept = ".json";
        input.addEventListener("change", function () {
            var file = input.files && input.files[0];
            if (!file || shown !== v) return;
            v.uploading = true;
            global.fetch("/transfer/", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: { "X-PadForge-File": encodeURIComponent(file.name), "X-PadForge-Open": "1" },
                body: file
            }).then(function (r) {
                return r.status === 200 ? r.json() : null;
            }).then(function (answer) {
                if (answer && typeof answer.token === "string") call(v, "ImportFromFileButton_Click", { token: answer.token });
            }, function () { }).then(function () { v.uploading = false; });
        });
        input.click();
    }

    // Import from File takes no click while an import runs (122). The box
    // tells it before the picker and Import (ManagePresets.cs,
    // PageMembers), so the part with the focus is still on here, and is
    // kept for the import's end.
    function drawImportButton(v) {
        var on = v.obj.ImportFromFileButtonIsEnabled !== false, b = v.importButton;
        if (b.disabled === !on) return;
        if (!on) {
            var a = document.activeElement;
            v.focusBeforeBusy = a && v.frame.contains(a) ? a : null;
        }
        b.disabled = !on;
        giveBack(v);
    }

    // The focus goes back where it was when the import ends, if that part
    // still takes it (SetBusy, 125-126). Each part comes on in a message
    // of its own, so this runs after each, until the focus's part is on.
    function giveBack(v) {
        var back = v.focusBeforeBusy;
        if (!back || v.obj.ImportFromFileButtonIsEnabled === false || back.disabled) return;
        v.focusBeforeBusy = null;
        if (back.isConnected && back !== document.activeElement) back.focus({ preventScroll: true });
    }

    // -- Import from a connected device --

    // The connected devices' picker (113-116), DialogSelect (Dialogs.xaml
    // 180-187) named by its heading's words. The closed box shows the
    // device's name alone, and the list the name over the line with its ids
    // (28-39). The list opening has the box read the devices again (115 and
    // 321), and what it read takes the place of what the open list shows. A
    // pick goes to the box as its row. The box refuses a row it lists no
    // more, and the picker then shows the box's own pick again. While an
    // import runs the picker takes no input (123).
    function devicePicker(v) {
        var d = v.obj, src = v.src, rows = [];
        var select = h("select", "mp-device");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("data-box-words", "");
        select.setAttribute("aria-label", W.ManageProfiles_ImportFromDevice);
        select.boxItemView = function (opt) {
            var look = h("div", "mp-device-look");
            el("div", "mp-device-name", opt.textContent, look);
            el("div", "mp-device-detail", opt.getAttribute("data-description"), look);
            return look;
        };
        function pick() {
            select.selectedIndex = typeof d.DeviceListSelectedIndex === "number" ? d.DeviceListSelectedIndex : -1;
            refresh(select);
        }
        function fill() {
            select.textContent = "";
            rows = list(d.DeviceListItems);
            rows.forEach(function (row, i) {
                var opt = el("option", null, str(row && row.DisplayName), select);
                opt.value = String(i);
                opt.setAttribute("data-description", str(row && row.DetailLine));
            });
            pick();
        }
        function enabled() {
            select.disabled = d.DeviceListIsEnabled === false;
            refresh(select);
            giveBack(v);
        }
        select.addEventListener("dropdownopened", function () { call(v, "DeviceList_DropDownOpened"); });
        select.addEventListener("change", function () {
            var row = known(rows[select.selectedIndex]);
            if (row) call(v, "DeviceList_SelectionChanged", row);
            src.settle(d, "DeviceListSelectedIndex", pick);
        });
        fill();
        enabled();
        src.watch(d, "DeviceListItems", fill);
        src.watch(d, "DeviceListSelectedIndex", pick);
        src.watch(d, "DeviceListIsEnabled", enabled);
        return select;
    }

    // Import (117-119), the dialog's default button, which Enter runs where
    // nothing else takes it (pages/profiles.js, dialogKeys). It takes a
    // click with a device picked and no import running (124 and 317). The
    // box makes the preset and closes the dialog with it, and the pad's slot
    // takes it (344-369).
    function deviceImport(v) {
        var b = v.deviceButton = button("mp-button mp-device-import", W.ImportFromDevice_Import);
        v.enter = function () { if (!b.disabled) call(v, "ImportButton_Click"); };
        b.addEventListener("click", function () { v.enter(); });
        function enabled() {
            b.disabled = v.obj.ImportButtonIsEnabled !== true;
            giveBack(v);
        }
        enabled();
        v.src.watch(v.obj, "ImportButtonIsEnabled", enabled);
        return b;
    }

    // -- The window --

    // The body (46-124): the presets added, with their heading, while
    // there is one at least (139), Import from File in a SettingRow 44 tall
    // at the least (103-107), the connected devices' heading over their
    // picker, which fills its row (SettingRow.Fills), and Import, 10 after
    // it (109-120), and the status line, 8 under them, read out politely,
    // 13 in the secondary text and wrapping, which keeps its line when it is
    // empty (122-123).
    function body(v, Kit) {
        var d = v.obj, src = v.src;
        var block = el("div", "mp-block", null, v.body);
        var head = el("div", "pr-dlg-head3 mp-head", W.ManageProfiles_Imported, block);
        head.setAttribute("role", "heading");
        head.setAttribute("aria-level", "2");
        var frame = el("div", "pr-cf-list mp-list", null, block);
        var scroll = v.scroll = el("div", "mp-scroll", null, frame);
        scroll.setAttribute("role", "list");
        scroll.setAttribute("aria-label", W.ManageProfiles_Imported);
        scroll.setAttribute("data-ui", "ScrollViewer");
        function blockShown() { block.hidden = d.ImportedBlockVisible !== true; }
        blockShown();
        src.watch(d, "ImportedBlockVisible", blockShown);
        drawRows(v);
        src.watch(d, "ImportedListItems", function () { drawRows(v); });
        src.watch(d, "ImportedListIsEnabled", function () { drawEnabled(v); });
        listInput(v);

        var row = Kit.settingRow({ minHeight: 44 });
        var imp = v.importButton = button("mp-button", W.ManageProfiles_ImportFromFile);
        imp.addEventListener("click", function () { importFromFile(v); });
        row.add(imp);
        v.body.appendChild(row);
        drawImportButton(v);
        src.watch(d, "ImportFromFileButtonIsEnabled", function () { drawImportButton(v); });

        var from = el("div", "pr-dlg-head3", W.ManageProfiles_ImportFromDevice, v.body);
        from.setAttribute("role", "heading");
        from.setAttribute("aria-level", "2");
        var devices = Kit.settingRow({ minHeight: 44 });
        devices.add(devicePicker(v), deviceImport(v));
        v.body.appendChild(devices);

        var status = el("div", "mp-status", null, v.body);
        status.setAttribute("aria-live", "polite");
        function statusShown() { status.textContent = str(d.StatusTextText); }
        statusShown();
        src.watch(d, "StatusTextText", statusShown);
    }

    // Close (38-44), DialogButton at the foot's end, which is IsCancel, so
    // Escape does the same. Its handler closes the dialog, with the preset
    // an import added picked on the pad's slot (336-337, PadPage.xaml.cs
    // 5821-5832).
    function foot(v) {
        var close = button("pr-dlg-button", W.Common_Close);
        close.addEventListener("click", function () { call(v, "CloseButton_Click"); });
        v.foot.appendChild(close);
    }

    function openDialog(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        v.rows = [];
        v.stop = null;
        v.enabled = true;
        v.deleting = null;
        v.uploading = false;
        v.focusBeforeBusy = null;
        v.cancel = function () { call(v, "CloseButton_Click"); };
        v.enter = null;
        Win.frame(v, W.ManageProfiles_Title, { id: "mp-dlg", cls: "mp-dialog" });
        Win.subtitle(v, W.ManageProfiles_Description);
        body(v, Kit);
        foot(v);
        Win.mount(v);
        Win.run(v);
        // Loaded gives Import from File the focus (96).
        if (!v.importButton.disabled) v.importButton.focus({ preventScroll: true });
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        if (v.scroll.boxBar && v.scroll.boxBar.stop) v.scroll.boxBar.stop();
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialog the settings hold (root.Main.Settings), from each graph
    // on, as devices-sdl.js follows the SDL mapping dialog: a new dialog in
    // place of the one shown, none when it goes back to null. The box shows
    // one at a time (ManagePresets.cs, ShowPresetsDialog).
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, mainSrc = null, setSrc = null;
        M.onGraph(function (root) {
            [rootSrc, mainSrc, setSrc].forEach(function (s) { if (s) s.close(); });
            mainSrc = setSrc = null;
            closeDialog(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var settings = null;
            function sync() {
                var d = settings ? known(settings.ManageProfilesDialog) : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            function followSettings(main) {
                if (setSrc) setSrc.close();
                setSrc = new Kit.Source();
                settings = main ? known(main.Settings) : null;
                if (settings) setSrc.watch(settings, "ManageProfilesDialog", sync);
                sync();
            }
            function followMain() {
                if (mainSrc) mainSrc.close();
                mainSrc = new Kit.Source();
                var main = known(root.Main);
                if (main) mainSrc.watch(main, "Settings", function () { followSettings(main); });
                followSettings(main);
            }
            rootSrc.watch(root, "Main", followMain);
            followMain();
        });
    }

    follow();
})(window);
