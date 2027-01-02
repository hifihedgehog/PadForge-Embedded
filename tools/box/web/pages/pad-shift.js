// The Shift Layer window: PadForge's ShiftActivatorDialog
// (Views/ShiftActivatorDialog.xaml and ShiftActivatorDialog.xaml.cs,
// bb59658c8) as the box holds it open for a pad. AddShiftLayer_Click and
// ShiftLayer_Configure_Click on the pad open it (model/PageRoot.Layers.cs),
// and the pad's ShiftDialog then holds the window (model/ShiftDialog.cs)
// until it closes, when it goes back to null. The box runs the window's own
// handlers: the page draws the window from the members the box sends, and
// sends each change as a set and each click as a call. The box answers a
// set with the member's value, and sends every other member the handler
// changed after a set or a call (model/ShiftDialog.cs, Changed).
//
// BoxDialogWindow (pages/profiles.js) draws the window, as it draws the
// profile's dialogs, and the section kit (pages/pad-kit.js) its rows. While
// the window is open the box refuses every set and call outside it, and the
// page under it takes no press and no focus.
//
// Record beside each input (InputRecordButton and ChordSecondRecordButton,
// 136-138 and 167-169) runs PadForge's recorder on the box, which hears the
// slot's own online devices. The input it hears comes back as the picked
// one, and the box tells the page when a recording ends by itself
// (ShiftDialog.cs, HearRecording).
//
// Delete Layer closes the window, and the box then asks PadForge's confirm
// (PadPage.xaml.cs 3460-3464), as a layer tab's Delete does. The box holds
// the confirm as the pad's ConfirmDialog (model/Confirm.cs), and this file
// draws it in the same frame (The confirm, below).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key): every key the window's markup names, in the order it first
    // names it, the three hints Save shows (ShiftActivatorDialog.xaml.cs
    // 924, 931 and 946), and Stop, which a Record button says while it
    // records (781).
    var SW = BoxWords({
        Pad_Shift_Delete: "Delete Layer", // 4077
        Common_Cancel: "Cancel", // 63
        Common_Save: "Save", // 62
        Pad_Shift_NameLabel: "Name", // 4046
        Pad_Shift_Icon_Tooltip: "Pick an emoji or an image to show on the flyout when this layer is engaged.", // 4072
        Pad_Shift_LayerName: "Layer Name", // 4045
        Pad_Shift_ChooseInput: "Choose an Input", // 4052
        Common_Record: "Record", // 107
        Common_Clear: "Clear", // 109
        Pad_Shift_AxisThreshold: "Axis Threshold", // 4084
        Pad_Shift_UnmappedControls: "Unmapped Controls", // 4053
        Pad_Shift_InheritUnmapped_Tooltip: "With Fall Through to Base, controls this layer does not map keep their Base mappings. With Do Nothing, the layer replaces Base entirely and those controls stay off.", // 4110
        Pad_Shift_FallThroughToBase: "Fall Through to Base", // 4054
        Pad_Shift_DoNothing: "Do Nothing", // 4055
        Common_More: "More", // 79
        Pad_Shift_Mode: "Mode", // 4058
        Pad_Shift_Kind: "Activator Kind", // 4093
        Pad_Shift_HostLayer: "Only While in Layer", // 4086
        Pad_Shift_Flyout: "Flyout", // 4111
        Pad_Shift_HostLayer_Tooltip: "The input only counts while the chosen layer is active. The check happens when the input goes down and holds for the whole press. Any Layer means the input always counts. Author each layer\u2019s exits on that layer, with another activator or a Switch Layer macro.", // 4088
        Pad_Shift_FireOnRelease: "Fire on Release", // 4106
        Pad_Shift_FireOnRelease_Tooltip: "Waits until the button is let go before this activator fires. If a hold delay is set, the press must last that long for the release to count.", // 4107
        Pad_Shift_PostponeMapping: "Also Fire Activator\u2019s Own Mapping", // 4108
        Pad_Shift_PostponeMapping_Tooltip: "When checked, the activator button still drives any row that uses it as a source. One press both changes layer and fires the button\u2019s own mapping. When unchecked (default), the activator press is consumed by the layer change only.", // 4109
        Pad_Shift_CycleLayers: "Cycle Through Layers", // 4085
        Pad_Shift_CycleWrap: "Wrap Around", // 4089
        Pad_Shift_CycleWrap_Tooltip: "When on, stepping past the last layer returns to the first, and past the first returns to the last. When off, the cursor stops at the ends.", // 4090
        Pad_Shift_CycleIncludeBase: "Include Base", // 4091
        Pad_Shift_CycleIncludeBase_Tooltip: "When on, the unshifted Base is a stop in the rotation, so cycling can land back on it. When off, the cursor stays on the checked layers and you return to Base with a separate activator.", // 4092
        Pad_Shift_Delay: "Delay", // 4082
        Pad_Shift_Delay_Tooltip: "How long the input must stay held before the layer reacts. For Hold mode this is a debounce. For Toggle, Latch, and Sticky it makes the switch a long press: the layer flips once when the hold crosses this time, and a shorter tap does nothing. 0 reacts instantly.", // 4083
        Common_Ms: "ms", // 121
        Pad_ResetShiftDelay: "Reset the delay to 0 (the layer reacts instantly).", // 4934
        Pad_Shift_AutoCancel: "Auto-Cancel After Inactivity", // 4925
        Pad_Shift_AutoCancel_Tooltip: "While the layer is toggled on, it switches itself back off after this many milliseconds with none of the layer\u2019s own mapped inputs active. The timer starts when the layer engages and restarts on every layer input. 0 keeps the layer on until you toggle it off yourself.", // 4928
        Pad_ResetShiftAutoCancel: "Reset auto-cancel to 0 (the layer stays on until toggled off).", // 4931
        Pad_ResetLayerColor: "Reset Layer Color", // 4071
        Pad_Shift_Color: "Layer Color", // 4070
        Pad_Lighting_Hex: "Hex", // 2072
        Common_None: "None", // 120
        Pad_Lighting_HexTooltip: "Enter a six-digit hex color (RRGGBB or #RRGGBB) and press Enter or click away to apply.", // 2073
        Pad_ResetLightbarRed: "Reset Red", // 3760
        Pad_ResetLightbarGreen: "Reset Green", // 3761
        Pad_ResetLightbarBlue: "Reset Blue", // 3762
        Pad_Shift_HintNameRequired: "Layer name is required.", // 4065
        Pad_Shift_HintNameDuplicate: "A layer with that name already exists on this slot.", // 4066
        Pad_Shift_HintInputRequired: "Pick an activator input.", // 4067
        Common_Stop: "Stop" // 105
    });

    var NS = "http://www.w3.org/2000/svg";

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
    function strokeGlyph(d, size, width) {
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", String(size));
        s.setAttribute("height", String(size));
        s.setAttribute("viewBox", "0 0 " + size + " " + size);
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", d);
        p.setAttribute("fill", "none");
        p.setAttribute("stroke", "currentColor");
        p.setAttribute("stroke-width", String(width));
        p.setAttribute("stroke-linecap", "round");
        p.setAttribute("stroke-linejoin", "round");
        s.appendChild(p);
        return s;
    }
    function refresh(e) { if (UI && UI.refresh) UI.refresh(e); }

    // Shows e while the box's member says the part it stands for is
    // Visible, and follows it.
    function shownBy(src, d, e, member) {
        function sync() { e.hidden = d[member] !== true; }
        sync();
        src.watch(d, member, sync);
    }

    // The window drawn now, or null.
    var shown = null;

    // -- The rows --

    // DialogLabel (Dialogs.xaml 124-130): 150 wide and 10 before what it
    // names, its words wrapping (pages/profiles.css, .pr-dlg-label).
    function label(words, tip) {
        var t = h("div", "pr-dlg-label", words);
        if (tip) t.title = tip;
        return t;
    }

    // The layer's icon (96-108), which the Shift Layer Flyout shows:
    // DialogButton 36 square with no padding, holding the picture 22 square
    // or the emoji at 16 in the emoji faces, the shift arrow while the layer
    // has no icon or its picture is gone (ShowSelectedIcon). A press opens
    // the shared icon picker under it (IconPickerButton_Click), which
    // pages/pad-macros.js draws over the window.
    function iconButton(v) {
        var d = v.obj, src = v.src, picker = global.BoxIconPicker;
        var icon = button("sh-icon-button");
        icon.title = SW.Pad_Shift_Icon_Tooltip;
        icon.setAttribute("aria-label", SW.Pad_Shift_Icon_Tooltip);
        var glyph = el("span", "sh-icon-glyph", null, icon), picture = el("img", "sh-icon-picture", null, icon);
        glyph.setAttribute("aria-hidden", "true");
        picture.alt = "";
        picture.draggable = false;
        function iconShown() {
            var address = d.IconPickerImageVisible === true ? str(d.IconPickerImageUrl) : "";
            glyph.textContent = str(d.IconPickerGlyphText);
            glyph.hidden = d.IconPickerGlyphVisible !== true;
            picture.hidden = !address;
            if (!address) picture.removeAttribute("src");
            else if (picture.getAttribute("src") !== address) picture.setAttribute("src", address);
        }
        iconShown();
        src.watch(d, ["IconPickerGlyphText", "IconPickerGlyphVisible", "IconPickerImageVisible", "IconPickerImageUrl"], iconShown);
        icon.disabled = !picker || !src.has(d, "IconPickerButton_Click");
        icon.addEventListener("click", function () {
            if (picker && src.has(d, "IconPickerButton_Click")) picker.open(src, d, "IconPickerButton_Click", icon);
        });
        return icon;
    }

    // The name row (93-112): its label, the icon button and, 10 after it,
    // the name, DialogTextBox taking the rest of the row (109-111), which
    // writes the window's text as the focus leaves it (pad-kit.js,
    // textEdit).
    function nameRow(v, Kit) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var name = v.name = Kit.textEdit(src, d, "LayerNameBoxText", { cls: "pr-dlg-name sh-name", label: SW.Pad_Shift_LayerName });
        name.setAttribute("data-fills", "");
        row.add(label(SW.Pad_Shift_NameLabel), iconButton(v), name);
        return row;
    }

    // An input's picker (123-130 and 154-161): DialogInputChipCombo
    // (Dialogs.xaml 188-199) in a Grid 200 wide (122), the window's input
    // choices grouped under each group's name (InputGroupHead, 44-50), each
    // showing its DisplayName. The pick goes to the box as the item itself,
    // and the box answers with the item it holds. While nothing is picked
    // the box shows Choose an Input over the picker (InputPlaceholder,
    // 131-135), which the closed box shows here in the tertiary color. The
    // device of the pick is the picker's tooltip and the help a screen
    // reader reads (ShowInputPick, 626-633).
    function inputPicker(v, groups, picked, placeholder, tip) {
        var d = v.obj, src = v.src;
        var select = h("select", "sh-input-chip");
        select.setAttribute("data-ui", "ComboBox");
        var values = [];
        function fill() {
            select.textContent = "";
            values = [];
            list(d[groups]).forEach(function (g) {
                if (!known(g)) return;
                var group = el("optgroup", null, null, select);
                group.label = str(g.Name);
                list(g.Items).forEach(function (it) {
                    if (!known(it)) return;
                    var opt = el("option", null, str(it.DisplayName), group);
                    opt.value = String(values.length);
                    values.push(it);
                });
            });
            pick();
        }
        function words() {
            if (d[placeholder] === true) select.setAttribute("data-placeholder", SW.Pad_Shift_ChooseInput);
            else select.removeAttribute("data-placeholder");
            var t = str(d[tip]);
            if (t) select.setAttribute("data-tip", t);
            else select.removeAttribute("data-tip");
            var box = select.boxCombo && select.boxCombo.box;
            if (box) {
                if (t) box.setAttribute("aria-description", t);
                else box.removeAttribute("aria-description");
            }
        }
        function pick() {
            var at = values.indexOf(known(d[picked]));
            var shownAt = -1;
            for (var i = 0; at >= 0 && i < select.options.length; i++) {
                if (select.options[i].value === String(at)) { shownAt = i; break; }
            }
            select.selectedIndex = shownAt;
            words();
            refresh(select);
        }
        select.addEventListener("change", function () {
            var opt = select.options[select.selectedIndex];
            var i = opt ? Number(opt.value) : -1;
            if (!(i >= 0 && i < values.length)) return;
            src.set(d, picked, values[i]);
            src.settle(d, picked, pick);
        });
        global.BoxPadKit.endsRecording(src, select, d, picked);
        src.watch(d, groups, fill);
        src.watch(d, picked, pick);
        src.watch(d, [placeholder, tip], function () {
            words();
            refresh(select);
        });
        fill();
        return select;
    }

    // Record beside an input's picker (136-138, 167-169): DialogRecordButton
    // (Dialogs.xaml 100-102), which is the pages' RecordButton (App.xaml
    // 1103-1110) with the dialogs' corners. Its face is RecordFace
    // (1089-1102): the ember dot and Record, and a square and Stop while the
    // window's button holds the stop glyph, E71A. The same word names it
    // for a screen reader (ShowRecording, ShiftActivatorDialog.xaml.cs
    // 778-782). A press starts a recording, and the next one ends it.
    var GLYPH_STOP = String.fromCharCode(0xE71A);
    function recordButton(v, Kit, glyph, command) {
        var d = v.obj, src = v.src;
        var b = button("sh-record", null);
        el("span", "sh-record-mark", null, b);
        var word = el("span", null, null, b);
        function draw() {
            var stopping = d[glyph] === GLYPH_STOP;
            b.classList.toggle("stop", stopping);
            word.textContent = stopping ? SW.Common_Stop : SW.Common_Record;
            b.setAttribute("aria-label", word.textContent);
        }
        draw();
        src.watch(d, glyph, draw);
        return Kit.commandButton(src, b, d, command);
    }

    // An input's row (119-146, 150-176): its label, which follows the mode
    // (InputLabel and ChordLabel, ApplyModeVisibility 817-879), the
    // picker, Record, and Clear, DialogClearButton (Dialogs.xaml 94-98), the
    // quiet reset look 10 after Record in the row's flow, its X drawn 1.2
    // wide in the button's own color. The label's words name the picker
    // for a screen reader (127).
    function inputRow(v, Kit, o) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var words = label("");
        var holder = h("span", "sh-input-holder");
        var select = inputPicker(v, o.groups, o.picked, o.placeholder, o.tip);
        holder.appendChild(select);
        function labelShown() {
            var t = str(d[o.label]);
            words.textContent = t;
            if (t) select.setAttribute("aria-label", t);
            else select.removeAttribute("aria-label");
            var box = select.boxCombo && select.boxCombo.box;
            if (box) {
                if (t) box.setAttribute("aria-label", t);
                else box.removeAttribute("aria-label");
            }
        }
        labelShown();
        src.watch(d, o.label, labelShown);
        // The slot keeps Clear in the row's flow: the row docks every
        // reset look at its end (controls.css, SettingRow), and
        // DialogClearButton docks left (97).
        var slot = h("span", "sh-clear-slot");
        var clear = Kit.commandButton(src, el("button", "ui-button quiet-reset sh-clear", null, slot), d, o.clear);
        clear.type = "button";
        clear.title = SW.Common_Clear;
        clear.setAttribute("aria-label", SW.Common_Clear);
        clear.appendChild(strokeGlyph("M 4,4 L 12,12 M 12,4 L 4,12", 16, 1.2));
        row.add(words, holder, recordButton(v, Kit, o.glyph, o.record), slot);
        row.picker = select;
        return row;
    }

    // A picker of the window's choices (199-205, 216-221, 232-237 and
    // 250-254): DialogSelect (Dialogs.xaml 180-187) 200 to 300 wide, taking
    // the row's room up to 300 (SettingRow.Fills). o: { items (the member
    // that lists them), display and value (DisplayMemberPath and
    // SelectedValuePath), described (the PickLook template, 54-67, which
    // shows each choice's Description under its name in the open list),
    // label, tip (the picker's own tooltip) }.
    function choicePicker(v, Kit, prop, o) {
        var d = v.obj, src = v.src;
        var select = h("select", "sh-select");
        select.setAttribute("data-ui", "ComboBox");
        select.style.minWidth = "200px";
        select.style.maxWidth = "300px";
        if (o.label) select.setAttribute("aria-label", o.label);
        if (o.tip) select.setAttribute("data-tip", o.tip);
        if (o.described) select.setAttribute("data-pick-template", "");
        var values = [];
        function fill() {
            select.textContent = "";
            values = [];
            list(d[o.items]).forEach(function (it) {
                if (!known(it)) return;
                var opt = el("option", null, str(it[o.display]), select);
                opt.value = String(values.length);
                if (o.described) opt.setAttribute("data-description", str(it.Description));
                values.push(it[o.value]);
            });
            pick();
        }
        function pick() {
            var v2 = d[prop];
            select.selectedIndex = v2 == null ? -1 : values.indexOf(v2);
            refresh(select);
        }
        select.addEventListener("change", function () {
            var i = select.selectedIndex;
            if (!(i >= 0 && i < values.length)) return;
            src.set(d, prop, values[i]);
            src.settle(d, prop, pick);
        });
        src.watch(d, o.items, fill);
        src.watch(d, prop, pick);
        fill();
        return Kit.fillsSlot(select, 300);
    }

    // A row of a picker and its reset, SettingResetButton (App.xaml
    // 753-764), which runs ResetSetting_Click with the reset's Tag.
    function choiceRow(v, Kit, words, rowTip, picker, tag) {
        var row = Kit.settingRow({ minHeight: 44 });
        row.add(label(words, rowTip), picker, Kit.settingReset(v.src, v.obj, "ResetSetting_Click", words, { tag: tag }));
        return row;
    }

    // A value typed in place (DialogValueEdit, Dialogs.xaml 202-244), which
    // writes as the focus leaves it (UpdateSourceTrigger=LostFocus), in
    // the format the binding gives it.
    function valueBox(v, Kit, prop, o) {
        var box = Kit.valueEdit(v.src, v.obj, prop, {
            int: o.int, lo: o.lo, hi: o.hi, format: o.format, box: "sh-value-edit", label: o.label
        });
        if (o.minWidth) box.style.minWidth = o.minWidth + "px";
        return box;
    }

    // A slider row (180-192, 324-344, 346-366): its label, RowSlider (41-45,
    // EmberSlider at most 280 wide, which snaps to its ticks), the value
    // typed in place, the unit and the reset, the value starting a column
    // 84 wide (ValueWidth).
    function sliderRow(v, Kit, o) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44, valueWidth: 84 });
        var slider = Kit.uiSlider(src, d, o.prop, {
            min: o.min, max: o.max, tick: o.tick, snap: true, label: o.words, tip: o.sliderTip, cls: "sh-row-slider"
        });
        slider.style.setProperty("--MaxWidth", "280px");
        var parts = [label(o.words, o.labelTip), slider, valueBox(v, Kit, o.prop, { format: o.format, minWidth: o.boxMinWidth, label: o.words })];
        if (o.unit) parts.push(h("span", "sh-unit", o.unit));
        parts.push(o.reset);
        row.add.apply(row, parts);
        return row;
    }

    // A check box row (267-276, 278-287, 307-317): the box where a row's
    // control stands, 150 in, its words its own, and its reset. The box is
    // the shared CheckBox (controls/controls.js).
    function checkRow(v, Kit, prop, words, tip, tag) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var lab = h("label", "ui-check sh-check");
        lab.setAttribute("data-ui", "CheckBox");
        if (tip) lab.title = tip;
        var input = el("input", null, null, lab);
        input.type = "checkbox";
        el("span", "ui-check-text", words, lab);
        function checked(on) {
            input.checked = on === true;
            refresh(input);
        }
        checked(d[prop]);
        input.addEventListener("change", function () {
            src.set(d, prop, input.checked);
            src.settle(d, prop, checked);
        });
        src.watch(d, prop, checked);
        row.add(lab, Kit.settingReset(src, d, "ResetSetting_Click", words, { tag: tag }));
        return row;
    }

    // A head with a button docked at its right (290-294, 390-399): a
    // DockPanel of DialogHead3, 13 SemiBold in the secondary text, a
    // heading of level 2, and the button.
    function dockHead(words, end) {
        var head = h("div", "sh-dock");
        var t = el("div", "pr-dlg-head3 sh-dock-head", words, head);
        t.setAttribute("role", "heading");
        t.setAttribute("aria-level", "2");
        head.appendChild(end);
        return head;
    }

    // -- The cycle's list --

    // CycleLayersList (295-305): a ListBox of SelectionMode Multiple in
    // DialogList (Dialogs.xaml 252-258), at most 160 tall, each row
    // DialogListItem (282-295, 344-352) holding a CheckBox whose IsChecked
    // is the row's IsSelected (300-302). A press on a row's box toggles the
    // box, and a press on the row beside it toggles the row (ListBox.cs
    // 691-719, MakeToggleSelection), each a pick the box takes as the
    // window's SelectedItems (ShiftDialog.cs, CycleLayersListSelectedItems).
    // The list is one stop for Tab (TabNavigation Once, ListBox.cs 62-63):
    // Tab comes to the row that had the focus last, the first at the
    // start, and goes on past the list. Up and Down move the focus from
    // row to row, Left and Right do nothing in a list that runs down, and
    // Space toggles the row that has the focus (341-470). Home, End, Page Up,
    // Page Down and the text search are the shared list's
    // (controls/controls.js, listKeys). The search reads the layer's name,
    // the row's ToString (ShiftActivatorDialog.xaml.cs 1065). The rows' boxes
    // take no Tab.
    function cycleList(v) {
        var d = v.obj, src = v.src;
        var frame = h("div", "pr-cf-list sh-cycle-list");
        var scroll = el("div", "sh-cycle-scroll", null, frame);
        scroll.setAttribute("data-ui", "ScrollViewer");
        scroll.setAttribute("role", "listbox");
        scroll.setAttribute("aria-multiselectable", "true");
        scroll.setAttribute("aria-label", SW.Pad_Shift_CycleLayers);
        src.keyboardLast();
        var rows = [], active = null;
        function picked() { return list(d.CycleLayersListSelectedItems).map(known).filter(Boolean); }
        function sync() {
            var now = picked();
            rows.forEach(function (r) {
                var on = now.indexOf(r.item) >= 0;
                r.node.setAttribute("aria-selected", on ? "true" : "false");
                if (r.input.checked !== on) {
                    r.input.checked = on;
                    refresh(r.input);
                }
            });
        }
        function toggle(item) {
            var now = picked(), at = now.indexOf(item);
            if (at >= 0) now.splice(at, 1);
            else now.push(item);
            src.set(d, "CycleLayersListSelectedItems", now);
            src.settle(d, "CycleLayersListSelectedItems", sync);
        }
        function stop(r) {
            active = r;
            rows.forEach(function (x) { x.node.tabIndex = x === r ? 0 : -1; });
        }
        function focusRow(r) {
            if (!r) return;
            stop(r);
            r.node.focus();
            r.node.scrollIntoView({ block: "nearest" });
        }
        function fill() {
            var was = active ? active.item : null;
            scroll.textContent = "";
            rows = [];
            active = null;
            list(d.CycleLayersListItems).forEach(function (it) {
                if (!known(it)) return;
                var node = el("div", "sh-cycle-row", null, scroll);
                node.setAttribute("role", "option");
                var lab = el("label", "ui-check", null, node);
                lab.setAttribute("data-ui", "CheckBox");
                var input = el("input", null, null, lab);
                input.type = "checkbox";
                input.tabIndex = -1;
                el("span", "ui-check-text", str(it.DisplayName), lab);
                var r = { item: it, node: node, input: input };
                rows.push(r);
                input.addEventListener("change", function () { toggle(it); });
                node.addEventListener("click", function (e) {
                    if (!e.target.closest(".ui-check")) toggle(it);
                });
                node.addEventListener("focusin", function () { stop(r); });
                node.addEventListener("focus", function () { node.classList.toggle("kb", src.keyboardLast()); });
                node.addEventListener("blur", function () { node.classList.remove("kb"); });
            });
            var again = rows.filter(function (r) { return r.item === was; })[0];
            stop(again || rows[0] || null);
            sync();
            if (v.live) UI.upgrade(scroll);
        }
        UI.listKeys(scroll, {
            rows: function () { return rows.map(function (r) { return r.node; }); },
            words: function (i) { return str(rows[i].item.DisplayName); },
            go: function (i) { reached(rows[i]); }
        });
        function reached(r) {
            focusRow(r);
            r.node.classList.add("kb");
        }
        scroll.addEventListener("keydown", function (e) {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            var r = rows.filter(function (x) { return x.node.contains(e.target); })[0];
            if (!r) return;
            var i = rows.indexOf(r), to = null;
            if (e.key === "ArrowDown") to = rows[i + 1] || r;
            else if (e.key === "ArrowUp") to = rows[i - 1] || r;
            else if (e.key === " " && e.target === r.node) {
                e.preventDefault();
                toggle(r.item);
                return;
            } else return;
            e.preventDefault();
            reached(to);
        });
        fill();
        src.watch(d, "CycleLayersListItems", fill);
        src.watch(d, "CycleLayersListSelectedItems", sync);
        return frame;
    }

    // The cycle's block (289-319): its head with the list's reset, the
    // list, Wrap Around and Include Base.
    function cycleBlock(v, Kit) {
        var block = h("div", "sh-cycle");
        block.appendChild(dockHead(SW.Pad_Shift_CycleLayers,
            Kit.settingReset(v.src, v.obj, "ResetSetting_Click", SW.Pad_Shift_CycleLayers, { tag: "CycleLayers" })));
        block.appendChild(cycleList(v));
        block.appendChild(checkRow(v, Kit, "CycleWrapBoxIsChecked", SW.Pad_Shift_CycleWrap, SW.Pad_Shift_CycleWrap_Tooltip, "CycleWrap"));
        block.appendChild(checkRow(v, Kit, "CycleIncludeBaseBoxIsChecked", SW.Pad_Shift_CycleIncludeBase,
            SW.Pad_Shift_CycleIncludeBase_Tooltip, "CycleIncludeBase"));
        return block;
    }

    // -- The color --

    // ChannelRedBrush, ChannelGreenBrush and ChannelBlueBrush by the
    // letters the rows show (EmberTheme.cs 235-237).
    var CHANNELS = [["R", "red", "ColorPickerRed", "ResetRed_Click", "Pad_ResetLightbarRed"],
        ["G", "green", "ColorPickerGreen", "ResetGreen_Click", "Pad_ResetLightbarGreen"],
        ["B", "blue", "ColorPickerBlue", "ResetBlue_Click", "Pad_ResetLightbarBlue"]];

    // The hex box (417-422): DialogTextBox 110 wide in tabular figures,
    // None while it is empty. The box's text is the window's own, which the
    // box sets from the color (UpdateHexBoxFromPicker, 482-487). Typed text
    // goes to the box when Enter comes and when the focus leaves, each of
    // which applies it (ColorHexBox_KeyDown and ColorHexBox_LostFocus,
    // 489-496): a six-digit color sets the plate, and any other text gives
    // way to the color's own (498-523).
    function hexBox(v, Kit) {
        var d = v.obj, src = v.src;
        var input = Kit.keyboardRing(src, h("input", "text-box sh-hex"));
        var put = Kit.textSelection(src, input);
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("data-number", "");
        input.placeholder = SW.Common_None;
        input.title = SW.Pad_Lighting_HexTooltip;
        input.setAttribute("aria-label", SW.Pad_Lighting_Hex);
        var dirty = false;
        function shown(t) {
            put(str(t), false);
            dirty = false;
        }
        shown(d.ColorHexBoxText);
        function typed() {
            if (!dirty) return;
            dirty = false;
            src.set(d, "ColorHexBoxText", input.value);
        }
        input.addEventListener("input", function () { dirty = true; });
        input.addEventListener("blur", function () {
            typed();
            if (src.has(d, "ColorHexBox_LostFocus")) src.invoke(d, "ColorHexBox_LostFocus");
        });
        input.enterKey = function () {
            typed();
            if (src.has(d, "ColorHexBox_KeyDown")) src.invoke(d, "ColorHexBox_KeyDown", { key: "Enter" });
        };
        src.watch(d, "ColorHexBoxText", shown);
        return input;
    }

    // ColorBlock (389-460): its head with Reset Layer Color, the color
    // plate, the swatch with the hex box beside it, and a row for each
    // channel. The swatch is 48 by 34 with corners 6 in the steel line on
    // the field's fill, the color inside it at corners 5, gone while the
    // layer has none (ColorPreviewFill, Hidden, 482-487). Each channel's
    // row is 40 tall at the least: its letter (DzLabelTight, 26-30) in the
    // channel's color, the slider (DzRgbSlider, 31-40), the byte typed in
    // place (MinWidth 30) and the channel's reset.
    function colorBlock(v, Kit) {
        var d = v.obj, src = v.src;
        var block = h("div", "sh-color");
        block.appendChild(dockHead(SW.Pad_Shift_Color, Kit.resetButton(src, d, "ClearColor_Click", SW.Pad_ResetLayerColor)));
        var plate = Kit.colorPicker(src, d, ["ColorPickerRed", "ColorPickerGreen", "ColorPickerBlue"]);
        plate.classList.add("sh-plate");
        block.appendChild(plate);
        var line = el("div", "sh-hex-line", null, block);
        var swatch = el("span", "sh-swatch", null, line);
        var fill = el("span", "sh-swatch-fill", null, swatch);
        function paint() {
            fill.style.background = "rgb(" + Kit.toByte(d.ColorPickerRed) + ", " + Kit.toByte(d.ColorPickerGreen) + ", " +
                Kit.toByte(d.ColorPickerBlue) + ")";
            fill.style.visibility = d.ColorPreviewFillVisible === true ? "visible" : "hidden";
        }
        paint();
        src.watch(d, ["ColorPickerRed", "ColorPickerGreen", "ColorPickerBlue", "ColorPreviewFillVisible"], paint);
        el("span", "sh-hex-label", SW.Pad_Lighting_Hex, line);
        line.appendChild(v.hex = hexBox(v, Kit));
        CHANNELS.forEach(function (c) {
            var row = Kit.settingRow({ minHeight: 40 });
            var slider = Kit.uiSlider(src, d, c[2], { min: 0, max: 255, tick: 1, snap: true, label: c[0], cls: "sh-rgb-slider" });
            slider.style.setProperty("--MaxWidth", "280px");
            row.add(h("span", "sh-channel " + c[1], c[0]), slider,
                valueBox(v, Kit, c[2], { int: true, lo: 0, hi: 255, minWidth: 30, label: c[0] }),
                Kit.resetButton(src, d, c[3], SW[c[4]]));
            block.appendChild(row);
        });
        return block;
    }

    // -- The window --

    // The rows by the names the box lists for BodyPanel and MorePanel
    // (ShiftDialog.cs, BodyPanelRows and MorePanelRows), a row with no
    // name by its place among those with none: the name row in the body,
    // Fire on Release's row and then Also Fire's in More. Base's window
    // moves FlyoutRow and ColorBlock to the body (CollapseForBaseMode,
    // 181-189).
    var BODY = ["", "InputRow", "ChordSecondRow", "AxisThresholdRow", "UnmappedRow", "ShiftMore"];
    var MORE = ["ModeRow", "KindRow", "HostLayerRow", "", "", "CycleBlock", "DelayRow", "AutoCancelRow", "FlyoutRow", "ColorBlock"];
    function place(into, names, rows, unnamed) {
        names.forEach(function (name) {
            var row = name === "" ? unnamed.shift() : rows[name];
            if (row) into.appendChild(row);
        });
    }

    function body(v, Kit, Win) {
        var d = v.obj, src = v.src;
        var stack = h("div", "pr-dlg-stack sh-body");
        var rows = {};

        rows.InputRow = inputRow(v, Kit, {
            label: "InputLabelText", groups: "InputComboGroups", picked: "InputComboSelectedItem",
            placeholder: "InputPlaceholderVisible", tip: "InputComboToolTip", clear: "InputClear_Click",
            glyph: "InputRecordButtonContent", record: "InputRecord_Click"
        });
        v.input = rows.InputRow.picker;
        rows.ChordSecondRow = inputRow(v, Kit, {
            label: "ChordLabelText", groups: "ChordSecondComboGroups", picked: "ChordSecondComboSelectedItem",
            placeholder: "ChordSecondPlaceholderVisible", tip: "ChordSecondComboToolTip", clear: "ChordSecondClear_Click",
            glyph: "ChordSecondRecordButtonContent", record: "ChordSecondRecord_Click"
        });
        v.chord = rows.ChordSecondRow.picker;
        rows.AxisThresholdRow = sliderRow(v, Kit, {
            prop: "AxisThresholdSliderValue", words: SW.Pad_Shift_AxisThreshold, min: 0.05, max: 1, tick: 0.05,
            format: function (x) { return Kit.fixedF(x, 2); }, boxMinWidth: 34,
            reset: Kit.settingReset(src, d, "ResetSetting_Click", SW.Pad_Shift_AxisThreshold, { tag: "AxisThreshold" })
        });

        // Unmapped Controls (196-206): Fall Through to Base and Do Nothing,
        // picked by place (InheritUnmappedCombo.SelectedIndex).
        var unmapped = Kit.comboBox(src, d, "InheritUnmappedComboSelectedIndex",
            [{ text: SW.Pad_Shift_FallThroughToBase }, { text: SW.Pad_Shift_DoNothing }],
            { byIndex: true, minWidth: 200, label: SW.Pad_Shift_UnmappedControls });
        unmapped.classList.add("sh-select");
        unmapped.style.maxWidth = "300px";
        unmapped.setAttribute("data-tip", SW.Pad_Shift_InheritUnmapped_Tooltip);
        rows.UnmappedRow = choiceRow(v, Kit, SW.Pad_Shift_UnmappedControls, null, Kit.fillsSlot(unmapped, 300), "InheritUnmapped");

        // More (208-210): DialogMoreRow, open where the box has it open.
        // The window opens it by itself for a layer that uses what it holds
        // (435), and the page tells the box when it opens or closes.
        var holder = h("div");
        var more = Win.moreRow(holder, {
            id: "sh-dlg-more-site", header: SW.Common_More, hint: str(d.ShiftMoreHint), expanded: d.ShiftMoreIsExpanded === true
        });
        rows.ShiftMore = more.node;
        more.toggle.addEventListener("click", function () {
            src.set(d, "ShiftMoreIsExpanded", more.node.classList.contains("expanded"));
            src.settle(d, "ShiftMoreIsExpanded", function (now) { more.expand(now === true); });
        });
        src.watch(d, "ShiftMoreIsExpanded", function (now) { more.expand(now === true); });
        src.watch(d, "ShiftMoreHint", function (t) { more.hint(str(t)); });
        var moreStack = el("div", "pr-dlg-stack", null, more.site);

        rows.ModeRow = choiceRow(v, Kit, SW.Pad_Shift_Mode, null, choicePicker(v, Kit, "ModeComboSelectedValue", {
            items: "ModeComboItems", display: "Name", value: "Value", described: true, label: SW.Pad_Shift_Mode
        }), "Mode");
        rows.KindRow = choiceRow(v, Kit, SW.Pad_Shift_Kind, null, choicePicker(v, Kit, "KindComboSelectedValue", {
            items: "KindComboItems", display: "Name", value: "Value", described: true, label: SW.Pad_Shift_Kind
        }), "Kind");
        rows.HostLayerRow = choiceRow(v, Kit, SW.Pad_Shift_HostLayer, SW.Pad_Shift_HostLayer_Tooltip,
            choicePicker(v, Kit, "HostLayerComboSelectedValue", {
                items: "HostLayerComboItems", display: "DisplayName", value: "LayerMask",
                label: SW.Pad_Shift_HostLayer, tip: SW.Pad_Shift_HostLayer_Tooltip
            }), "HostLayer");
        var fire = checkRow(v, Kit, "FireOnReleaseBoxIsChecked", SW.Pad_Shift_FireOnRelease, SW.Pad_Shift_FireOnRelease_Tooltip, "FireOnRelease");
        var postpone = checkRow(v, Kit, "PostponeMappingBoxIsChecked", SW.Pad_Shift_PostponeMapping,
            SW.Pad_Shift_PostponeMapping_Tooltip, "PostponeMapping");
        rows.CycleBlock = cycleBlock(v, Kit);
        rows.DelayRow = sliderRow(v, Kit, {
            prop: "DelaySliderValue", words: SW.Pad_Shift_Delay, labelTip: SW.Pad_Shift_Delay_Tooltip,
            sliderTip: SW.Pad_Shift_Delay_Tooltip, min: 0, max: 2000, tick: 50,
            // As wide as Auto-Cancel's under it (354), so the two values and
            // their units stand under each other. PadForge's is 34 (332).
            format: function (x) { return Kit.fixedF(x, 0); }, boxMinWidth: 42, unit: SW.Common_Ms,
            reset: Kit.resetButton(src, d, "ResetDelay_Click", SW.Pad_ResetShiftDelay)
        });
        rows.AutoCancelRow = sliderRow(v, Kit, {
            prop: "AutoCancelSliderValue", words: SW.Pad_Shift_AutoCancel, labelTip: SW.Pad_Shift_AutoCancel_Tooltip,
            sliderTip: SW.Pad_Shift_AutoCancel_Tooltip, min: 0, max: 30000, tick: 500,
            format: function (x) { return Kit.fixedF(x, 0); }, boxMinWidth: 42, unit: SW.Common_Ms,
            reset: Kit.resetButton(src, d, "ResetAutoCancel_Click", SW.Pad_ResetShiftAutoCancel)
        });
        // The flyout row (366-380): how long the Shift Layer Flyout shows
        // the layer, on the box's own display. InitFlyoutRow fills it with
        // three choices for a shift layer and two for Base, and the tooltip
        // of the label and the picker is the one for the window's kind. It
        // shows while the flyout is on under Extras, Overlays
        // (PadPage.xaml.cs, LayerFlyoutIsOn).
        rows.FlyoutRow = choiceRow(v, Kit, SW.Pad_Shift_Flyout, str(d.FlyoutLabelToolTip),
            choicePicker(v, Kit, "FlyoutComboSelectedValue", {
                items: "FlyoutComboItems", display: "Name", value: "Value",
                label: SW.Pad_Shift_Flyout, tip: str(d.FlyoutComboToolTip)
            }), "Flyout");
        rows.ColorBlock = colorBlock(v, Kit);

        // Each row shows while the box shows its part: a check box's row
        // follows its box (267 and 278).
        [["InputRow", "InputRowVisible"], ["ChordSecondRow", "ChordSecondRowVisible"],
            ["AxisThresholdRow", "AxisThresholdRowVisible"], ["UnmappedRow", "UnmappedRowVisible"],
            ["ShiftMore", "ShiftMoreVisible"], ["KindRow", "KindRowVisible"], ["HostLayerRow", "HostLayerRowVisible"],
            ["CycleBlock", "CycleBlockVisible"], ["DelayRow", "DelayRowVisible"], ["AutoCancelRow", "AutoCancelRowVisible"],
            ["FlyoutRow", "FlyoutRowVisible"]
        ].forEach(function (p) { shownBy(src, d, rows[p[0]], p[1]); });
        shownBy(src, d, fire, "FireOnReleaseBoxVisible");
        shownBy(src, d, postpone, "PostponeMappingBoxVisible");

        var bodyNames = Array.isArray(d.BodyPanelRows) ? d.BodyPanelRows : BODY;
        var moreNames = Array.isArray(d.MorePanelRows) ? d.MorePanelRows : MORE;
        place(stack, bodyNames, rows, [nameRow(v, Kit)]);
        place(moreStack, moreNames, rows, [fire, postpone]);
        return stack;
    }

    // The foot (70-87): Delete Layer leading it, DialogQuietButton
    // (Dialogs.xaml 59-67), shown for a layer that exists and is not Base
    // (430-434). It closes the window (DeleteLayerButton_Click,
    // ShiftActivatorDialog.xaml.cs 1053-1057), and the box asks the
    // confirm. Then the hint that stops a save, DialogFootNote (159-163)
    // in the wait color, read out politely (common:LiveText.Polite), and
    // Cancel and Save, the default button.
    function foot(v) {
        var d = v.obj, src = v.src;
        var del = button("sh-delete", SW.Pad_Shift_Delete);
        del.disabled = !src.has(d, "DeleteLayerButton_Click");
        del.addEventListener("click", function () {
            if (shown === v && src.has(d, "DeleteLayerButton_Click")) src.invoke(d, "DeleteLayerButton_Click");
        });
        shownBy(src, d, del, "DeleteLayerButtonVisible");
        var hint = h("div", "sh-hint");
        hint.setAttribute("aria-live", "polite");
        function hintShown() {
            hint.textContent = str(d.HintTextText);
            hint.hidden = d.HintTextVisible !== true;
        }
        hintShown();
        src.watch(d, ["HintTextText", "HintTextVisible"], function () {
            hintShown();
            heardHint(v);
        });
        var cancel = button("pr-dlg-button", SW.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        var save = button("ember-primary pr-dlg-button", SW.Common_Save);
        save.addEventListener("click", function () { saveWindow(v); });
        [del, hint, cancel, save].forEach(function (e) { v.foot.appendChild(e); });
        v.foot.classList.add("sh-foot");
    }

    // The name box takes the focus with its words selected
    // (ShiftActivatorDialog.xaml.cs 163 and 440-444). The kit's box puts
    // back the selection it kept when a key brought the focus, a moment
    // after the focus comes, so the whole name is selected again after it.
    function focusName(v, all) {
        var name = v.name;
        name.focus({ preventScroll: true });
        if (!all) return;
        name.select();
        v.src.later(0, function () { if (document.activeElement === name) name.select(); });
    }

    function focusPicker(select) {
        var box = select && select.boxCombo && select.boxCombo.box;
        if (box && box.getClientRects().length) box.focus();
    }

    // SaveButton_Click (895-1000). The box closes the window when it saves.
    // When its gate holds the window open it shows the hint and moves the
    // focus: to the name when it is blank, to the name with its words
    // selected when another layer has it, and to the picker that lacks an
    // input (921-957). The page moves the focus when the hint the gate
    // shows arrives. A gate that shows the same hint again changes no
    // member, so then the page reads where the window stands once the box
    // has answered (pad-kit.js, settle), a moment later than PadForge
    // moves it. PadForge moves the focus within Save, before any later
    // key or press, so the page moves it only while the focus is still
    // where Save left it.
    var HINTS = [SW.Pad_Shift_HintNameRequired, SW.Pad_Shift_HintNameDuplicate, SW.Pad_Shift_HintInputRequired];
    function hintFocus(v, saving) {
        var d = v.obj, text = d.HintTextText;
        v.saving = null;
        if (document.activeElement !== saving.from) return;
        if (text === SW.Pad_Shift_HintNameRequired) focusName(v, false);
        else if (text === SW.Pad_Shift_HintNameDuplicate) focusName(v, true);
        else if (text === SW.Pad_Shift_HintInputRequired) focusPicker(known(d.InputComboSelectedItem) ? v.chord : v.input);
    }
    function heardHint(v) {
        var d = v.obj;
        if (!v.saving || shown !== v || d.HintTextVisible !== true || HINTS.indexOf(d.HintTextText) < 0) return;
        hintFocus(v, v.saving);
    }
    // Save first writes the box that holds the keyboard, as Enter presses
    // Save while a box still has it (SaveButton_Click, 897-900), then sends
    // the click.
    function saveWindow(v) {
        var d = v.obj, src = v.src;
        if (shown !== v || !src.has(d, "SaveButton_Click")) return;
        var a = document.activeElement;
        if (a && v.frame.contains(a) && typeof a.commit === "function") a.commit();
        var saving = v.saving = { from: document.activeElement };
        src.invoke(d, "SaveButton_Click");
        src.settle(d, "HintTextText", function () {
            if (v.saving !== saving || shown !== v) return;
            if (d.HintTextVisible === true) hintFocus(v, saving);
            else v.saving = null;
        });
    }

    // Enter: Save is the window's default button (83-85). The box that
    // has the focus keeps it, and Save writes it. The hex box applies its
    // color on Enter before Save runs (489-493, which leaves Enter
    // unhandled), and its text has no binding for Save to write (417-422).
    function enterKey(v) {
        var a = document.activeElement;
        if (a && v.frame.contains(a) && typeof a.enterKey === "function") a.enterKey();
        saveWindow(v);
    }

    function openWindow(pad, d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        var src = v.src;
        v.pad = pad;
        v.cancel = function () {
            if (shown === v && src.has(d, "Cancel")) src.invoke(d, "Cancel");
        };
        v.enter = function () { enterKey(v); };
        Win.frame(v, str(d.Title), { id: "sh-dlg", cls: "sh-dialog" });
        // Enter and Escape are inputs anywhere in it while it records
        // (ShiftActivatorDialog.xaml 10, shell/recording.js).
        v.frame.setAttribute("data-records", "");
        function subtitle() { Win.subtitle(v, str(d.Subtitle)); }
        subtitle();
        src.watch(d, "Subtitle", subtitle);
        v.body.appendChild(body(v, Kit, Win));
        foot(v);
        Win.mount(v);
        Win.run(v);
        focusName(v, true);
    }

    function closeWindow(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- The confirm --

    // PadForge's confirm (Views/ConfirmDialog.xaml and .xaml.cs), which a
    // layer's Delete asks, from a tab or from the window's Delete Layer
    // (PadPage.xaml.cs 3914-3972 and 3460-3464), and which the Extended
    // card's Clone Device 1:1 asks or shows as a notice with no action
    // (5844-5907, ConfirmDialog.xaml.cs 33-37). The box holds it open as
    // the pad's ConfirmDialog (model/Confirm.cs) and sends all its words,
    // and the key of the action's look, DialogDangerButton or, for a step
    // forward, DialogPrimaryButton (.cs 41-42). BoxDialogWindow's confirm
    // draws it as every confirm on the page is drawn (pages/profiles.js
    // confirmFrame), and its Cancel and action go to the box as calls. The
    // Settings page's notice, which the theme gallery shows when Add Theme
    // cannot list a file or Save a Copy cannot write one
    // (ThemeGallery.xaml.cs 349 and 393), opens as the settings'
    // ConfirmDialog and is drawn and answered the same way.

    // The confirm drawn now, or null.
    var asked = null;

    function openConfirm(pad, d, before) {
        var Win = global.BoxDialogWindow;
        var v = asked = Win.view(d, before);
        var src = v.src;
        v.pad = pad;
        v.cancel = function () {
            if (asked === v && src.has(d, "Cancel")) src.invoke(d, "Cancel");
        };
        var cancel = Win.confirm(v, {
            title: str(d.Title),
            subtitle: str(d.Subtitle),
            detail: d.DetailTextVisible === true ? str(d.DetailTextText) : null,
            cancel: str(d.CancelButtonContent),
            action: d.ActionButtonVisible === true ? str(d.ActionButtonContent) : null,
            primary: d.ActionButtonStyle === "DialogPrimaryButton"
        }, function () {
            if (asked === v && src.has(d, "ActionButton_Click")) src.invoke(d, "ActionButton_Click");
        });
        Win.mount(v);
        Win.run(v);
        cancel.focus({ preventScroll: true });
    }

    function closeConfirm(restore) {
        var v = asked;
        if (!v) return;
        asked = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The window of the first pad whose ShiftDialog holds one, and the
    // confirm of the first pad whose ConfirmDialog holds one, else the
    // settings' own, from each graph on. The box opens one at a time, since
    // it refuses every other
    // call while one is open. Delete Layer closes the window and opens the
    // confirm in one call, so the confirm waits until the window has gone:
    // the window gives back the page it turned off as it goes, which would
    // free the page under a confirm drawn over it.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, padsSrc = null, settingsSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (padsSrc) padsSrc.close();
            if (settingsSrc) settingsSrc.close();
            padsSrc = settingsSrc = null;
            closeWindow(false);
            closeConfirm(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var settings = null;
            function sync() {
                var pad = list(root.Pads).filter(function (p) { return known(p) && known(p.ShiftDialog); })[0];
                var d = pad ? pad.ShiftDialog : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeWindow(!d);
                if (d) openWindow(pad, d, before);
                else confirmSync();
            }
            function confirmSync() {
                var pad = list(root.Pads).filter(function (p) { return known(p) && known(p.ConfirmDialog); })[0];
                var d = pad ? pad.ConfirmDialog : settings ? known(settings.ConfirmDialog) : null;
                if (asked ? asked.obj === d : !d) return;
                var before = asked ? asked.before : document.activeElement;
                closeConfirm(!d);
                if (d && !shown) openConfirm(pad, d, before);
            }
            function pads() {
                if (padsSrc) padsSrc.close();
                padsSrc = new Kit.Source();
                list(root.Pads).forEach(function (p) {
                    if (known(p)) {
                        padsSrc.watch(p, "ShiftDialog", sync);
                        padsSrc.watch(p, "ConfirmDialog", confirmSync);
                    }
                });
                sync();
                confirmSync();
            }
            function follows() {
                if (settingsSrc) settingsSrc.close();
                settingsSrc = new Kit.Source();
                var main = known(root.Main);
                settings = main ? known(main.Settings) : null;
                if (settings) settingsSrc.watch(settings, "ConfirmDialog", confirmSync);
                confirmSync();
            }
            rootSrc.watch(root, "Pads", pads);
            rootSrc.watch(root, "Main", follows);
            pads();
            follows();
        });
    }

    follow();
})(window);
