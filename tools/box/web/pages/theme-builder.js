// The theme builder: PadForge's ThemeBuilderDialog
// (Views/ThemeBuilderDialog.xaml and ThemeBuilderDialog.xaml.cs, bb59658c8,
// #591), which the Settings page's New Theme and a theme file's Edit and
// Enter open (pages/settings.js). The box runs the builder by its own
// lines, and Main.Settings.ThemeBuilderDialog holds it until it closes,
// when it goes back to null (model/ThemeBuilder.cs). The page draws the
// dialog from the members the box sends, sets NameBoxText as the name is
// typed, BaseBoxSelectedIndex as a base is picked and the picker's three
// bytes as it is dragged, and sends each other change as a call. The box
// answers a set with the member's value, and sends every other member a
// handler changed after a set or a call (ThemeBuilder.cs, Changed).
//
// PadForge wears the theme while the builder is open (ShowPreview,
// ThemeBuilderDialog.xaml.cs 612), and the page wears the look the box has
// on (shell/look.js), so each change shows on the page behind the dialog.
// Closing it puts the look back (128-136).
//
// BoxDialogWindow (pages/profiles.js) draws the window, and the section
// kit (pages/pad-kit.js) its rows. While it is open the box refuses every
// set and call outside it, and the
// page under it takes no press and no focus.
//
// Not drawn yet: the picture (46-113), from a Steam game or a file, its
// view, its position and its logo, and Match the Picture (120-124). Those
// parts decode and compose a picture through WPF, which the box does not
// do, so on the box they find no picture.
(function (global) {
    "use strict";

    var S = global.BoxShell;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialog's markup names and the box does not send. The
    // title, the line under it, the base's two items and each color's
    // words come from the box.
    var W = BoxWords({
        Common_Save: "Save", // 62
        Common_Cancel: "Cancel", // 63
        ThemeBuilder_Name: "Name", // 1123
        ThemeBuilder_Base: "Base", // 1125
        ThemeBuilder_BaseTip: "The ground the theme stands on. A dark theme has light text, and a light theme has dark text.", // 1126
        ThemeBuilder_Colors: "Colors" // 1138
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
    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }

    // The dialog drawn now, or null.
    var shown = null;

    // DialogLabel (Dialogs.xaml 124-130): 150 wide and 10 before what it
    // names, its words wrapping (pages/profiles.css, .pr-dlg-label).
    function label(words, tip) {
        var t = h("div", "pr-dlg-label", words);
        if (tip) t.title = tip;
        return t;
    }

    // A box whose text a TextChanged handler of the dialog reads as it is
    // typed (NameBox_TextChanged 316-319, OnHexChanged 230-234), as the SDL
    // dialog's boxes are (pages/devices-sdl.js, liveBox): each change of the
    // text goes to the box, an answer to a text still waiting leaves the
    // text alone, the last one puts the caret where WPF puts it after the
    // set (pad-kit.js, textSelection), and a text nobody here typed
    // replaces it. send(text) sends a change and read() reads the box's
    // text. Returns answered(), to run when the box's text may have
    // changed.
    function liveText(src, input, send, read) {
        var put = global.BoxPadKit.textSelection(src, input), waiting = [];
        put(read(), false);
        input.addEventListener("input", function () {
            waiting.push(input.value);
            send(input.value);
        });
        return function answered() {
            var t = read(), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (waiting.length) return;
                put(t, true);
            } else {
                waiting = [];
                put(t, false);
            }
        };
    }

    // The name row (28-34): DialogLabel and the name box, DialogTextBox
    // taking the row's room (SettingRow.Fills), at most 80 typed
    // (MaxLength, 31). Save is on only while the name has more than
    // spaces in it (316-319).
    function nameRow(v, Kit) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var input = v.name = Kit.keyboardRing(src, h("input", "text-box pr-dlg-name tb-name"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", W.ThemeBuilder_Name);
        input.setAttribute("data-fills", "");
        function limit() {
            var most = d.NameBoxMaxLength;
            if (typeof most === "number" && most > 0) input.maxLength = most;
            else input.removeAttribute("maxlength");
        }
        limit();
        src.watch(d, "NameBoxMaxLength", limit);
        var answered = liveText(src, input, function (t) {
            if (shown === v) src.set(d, "NameBoxText", t);
        }, function () { return str(d.NameBoxText); });
        src.watch(d, "NameBoxText", answered);
        row.add(label(W.ThemeBuilder_Name), input);
        return row;
    }

    // The base row (35-44): DialogLabel with its tip, and the base,
    // DialogSelect (Dialogs.xaml 180-187) at least 200 wide, whose two
    // items the box sends (41-42). A pick sets BaseBoxSelectedIndex, which
    // runs BaseBox_SelectionChanged (300-314).
    function baseRow(v, Kit) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var select = h("select", "tb-base");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.ThemeBuilder_Base);
        select.style.minWidth = "200px";
        function fill() {
            select.textContent = "";
            list(d.BaseBoxItems).forEach(function (words, i) {
                var opt = el("option", null, str(words), select);
                opt.value = String(i);
            });
            pick();
        }
        function pick() {
            var i = d.BaseBoxSelectedIndex;
            select.value = typeof i === "number" && i >= 0 ? String(i) : "";
            if (global.BoxUI && global.BoxUI.refresh) global.BoxUI.refresh(select);
        }
        fill();
        src.watch(d, "BaseBoxItems", fill);
        src.watch(d, "BaseBoxSelectedIndex", pick);
        select.addEventListener("change", function () {
            var i = Number(select.value);
            if (shown === v && i >= 0 && i === Math.floor(i)) src.set(d, "BaseBoxSelectedIndex", i);
        });
        row.add(label(W.ThemeBuilder_Base, W.ThemeBuilder_BaseTip), select);
        return row;
    }

    // One color's row, as BuildColorRows makes it (180-210): a SettingRow
    // at least 44 tall, the color's DialogLabel with its tip, then the
    // swatch and the box, centered. The swatch is a ToggleButton with 4
    // around and 8 after it, its tip and its spoken name the box's, holding
    // the chip, 22 square with corners of 5 and a hairline in
    // SteelLineBrush, filled with the color (186-195 and 212-218). A click
    // on it goes to the box, whose Checked opens the picker on the color
    // and whose Unchecked closes it (199-200, 251-264). The box is
    // DialogTextBox 116 wide that takes at most 7 (196), whose text goes to
    // the box as it is typed and takes the color once it reads as one
    // (201, OnHexChanged 230-234), and whose leaving writes the color back
    // into it in its own form (202, WriteHex 220-228).
    function colorRow(v, Kit, index) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var words = label("");
        var end = h("span", "tb-color-end");
        var swatch = button("tb-swatch", null);
        var chip = el("span", "tb-chip", null, swatch);
        chip.setAttribute("aria-hidden", "true");
        swatch.addEventListener("click", function () {
            if (shown === v && src.has(d, "Swatch_Click")) src.invoke(d, "Swatch_Click", { Index: index });
        });
        var input = Kit.keyboardRing(src, h("input", "text-box tb-hex"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        function at() { return list(d.ColorRowsRows)[index] || null; }
        var answered = liveText(src, input, function (t) {
            if (shown === v && src.has(d, "Hex_TextChanged")) src.invoke(d, "Hex_TextChanged", { Index: index, Text: t });
        }, function () { var r = at(); return r ? str(r.HexText) : ""; });
        input.addEventListener("blur", function () {
            if (shown === v && src.has(d, "Hex_LostFocus")) src.invoke(d, "Hex_LostFocus", { Index: index });
        });
        end.appendChild(swatch);
        end.appendChild(input);
        row.add(words, end);
        function sync() {
            var r = at();
            row.hidden = !r;
            if (!r) return;
            words.textContent = str(r.Label);
            if (str(r.Tip)) words.title = r.Tip;
            else words.removeAttribute("title");
            swatch.title = str(r.SwatchTip);
            swatch.setAttribute("aria-label", str(r.SwatchName));
            swatch.setAttribute("aria-pressed", r.Picking === true ? "true" : "false");
            chip.style.background = str(r.Chip);
            input.setAttribute("aria-label", str(r.HexName));
            if (typeof r.HexMaxLength === "number" && r.HexMaxLength > 0) input.maxLength = r.HexMaxLength;
            else input.removeAttribute("maxlength");
            answered();
        }
        sync();
        return { row: row, sync: sync };
    }

    // The body (27-128): the name, the base, the head of the colors,
    // DialogHead3 in a line of its own (117-119), the four colors' rows
    // (ColorRows, 126), and the picker, ColorPickerControl with 6 over it
    // and 4 under, at the left, shown while a swatch is down (127,
    // StartPicking and StopPicking 251-264), drawn as the shared control
    // draws it (pad-kit.js, colorPicker) and bound both ways to the
    // picker's three bytes, whose change runs the dialog's watcher on the
    // picker (126-127, OnPickerChanged 279-284).
    function body(v, Kit) {
        var d = v.obj, src = v.src;
        var stack = h("div", "tb-stack");
        stack.appendChild(nameRow(v, Kit));
        stack.appendChild(baseRow(v, Kit));
        var head = el("div", "pr-dlg-head3 tb-head", W.ThemeBuilder_Colors, stack);
        head.setAttribute("role", "heading");
        head.setAttribute("aria-level", "2");
        var rows = [0, 1, 2, 3].map(function (i) {
            var r = colorRow(v, Kit, i);
            stack.appendChild(r.row);
            return r;
        });
        src.watch(d, "ColorRowsRows", function () { rows.forEach(function (r) { r.sync(); }); });
        var plate = Kit.colorPicker(src, d, ["PickerRed", "PickerGreen", "PickerBlue"]);
        plate.classList.add("tb-plate");
        function plateShown() { plate.hidden = d.PickerVisible !== true; }
        plateShown();
        src.watch(d, "PickerVisible", plateShown);
        stack.appendChild(plate);
        return stack;
    }

    // Save (21-23), and Enter, since it is IsDefault: SaveButton_Click on
    // the box, after the texts typed before it, which went in order. The
    // box writes the theme and lists it, and closes the dialog once it is
    // listed (614-653). A theme opened for editing goes to its own file,
    // and a new one beside the box's program, under its name
    // (model/Transfers.cs, ArmSaveHere).
    function save(v) {
        if (shown !== v || !v.src.has(v.obj, "SaveButton_Click") || v.obj.SaveButtonEnabled !== true) return;
        v.src.invoke(v.obj, "SaveButton_Click");
    }

    // The foot (17-25): Cancel, DialogButton and IsCancel, then Save,
    // DialogPrimaryButton, on while the box says it is.
    function foot(v) {
        var d = v.obj, src = v.src;
        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        var yes = button("ember-primary pr-dlg-button", W.Common_Save);
        yes.addEventListener("click", function () { save(v); });
        function enabled() { yes.disabled = d.SaveButtonEnabled !== true || !src.has(d, "SaveButton_Click"); }
        enabled();
        src.watch(d, "SaveButtonEnabled", enabled);
        v.foot.appendChild(cancel);
        v.foot.appendChild(yes);
    }

    // The dialog opens with the focus in the name box and the name selected
    // (Loaded, 138-141).
    function focusName(v) {
        var name = v.name;
        name.focus({ preventScroll: true });
        name.select();
        v.src.later(0, function () { if (document.activeElement === name) name.select(); });
    }

    function openDialog(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        var src = v.src;
        v.cancel = function () {
            if (shown === v && src.has(d, "Cancel")) src.invoke(d, "Cancel");
        };
        v.enter = function () { save(v); };
        Win.frame(v, str(d.Title), { id: "tb-dlg", cls: "tb-dialog" });
        function words() {
            var title = v.frame.querySelector(".pr-dlg-title");
            if (title) title.textContent = str(d.Title);
            Win.subtitle(v, str(d.Subtitle));
        }
        Win.subtitle(v, str(d.Subtitle));
        src.watch(d, ["Title", "Subtitle"], words);
        v.body.appendChild(body(v, Kit));
        foot(v);
        Win.mount(v);
        Win.run(v);
        focusName(v);
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // The builder the box holds open for the settings (Main.Settings), from
    // each graph on, as pages/devices-sdl.js follows the settings' other
    // dialogs. A new builder takes the place of the one shown, and none is
    // shown once it goes back to null. The box keeps one open at a time,
    // since the builder's own opener cancels the settings' other dialogs
    // first (ThemeBuilder.cs, ShowBuilder).
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, holdSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (holdSrc) holdSrc.close();
            holdSrc = null;
            closeDialog(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var settings = null;
            function sync() {
                var d = settings ? known(settings.ThemeBuilderDialog) : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            function follows() {
                if (holdSrc) holdSrc.close();
                holdSrc = new Kit.Source();
                var main = known(root.Main);
                settings = main ? known(main.Settings) : null;
                if (settings) holdSrc.watch(settings, "ThemeBuilderDialog", sync);
                sync();
            }
            rootSrc.watch(root, "Main", follows);
            follows();
        });
    }

    follow();
})(window);
