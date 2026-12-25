// Checks the Shift Layer window (Views/ShiftActivatorDialog.xaml) and Add
// Layer (Views/PadPage.xaml 3103-3113) through the page on a box. The run
// makes slot 1 as Add a Controller's Xbox tile does when the box lists no
// slot (MainWindow.xaml.cs 6264-6281 at bb59658c8), shows the Buttons section's list,
// and presses Add Layer, which runs AddShiftLayer_Click on the box
// (PadPage.xaml.cs 3239-3291). The box holds the window as the pad's
// ShiftDialog (model/ShiftDialog.cs), and the page draws it
// (pages/pad-shift.js).
//
// In the window the run empties the name and presses Save, types a name
// and presses Enter, which asks for an input in Hold, picks the first
// input the picker lists, picks an emoji through the icon picker, opens
// More, picks Toggle, types a delay and a hex color, and presses Save
// (ShiftActivatorDialog.xaml.cs 895-1032). Each write goes to the box as
// the page sends it, and the run reads it back on a fresh connection.
// Configure on the new layer's tab then opens the window on the saved
// values, with Delete Layer shown and enabled. A name typed there and
// Cancel leave the layer as it was, and Escape closes the window too.
// Delete Layer's click, and the confirm it opens, are clicks/layer-tabs.js's.
//
// The keyboard goes where WPF puts it. A press on a button gives it the
// keyboard, which a scripted click does not, so the run gives it the
// focus first, as the browser does for a press. A page that is not the
// active window, as box-click.py's headless one is, raises no blur as the
// keyboard leaves a box, so the run raises it, as the kit's leave does.
// Save moves the keyboard to the part its hint names (925-956), the icon
// picker gives it back to the icon button (IconPicker, CloseToAnchor),
// and a closed window gives it back to the control that held it before.
//
// At the end the run closes whatever it left open: the icon picker by
// Dismiss on the pad's IconPicker, the window by Cancel, a confirm by
// Cancel. It shows Base, deletes each layer it added through PadForge's
// confirm, and removes the slot if it made it, whatever happened before.
// The notes name no slot, device or layer: they give counts, indexes and
// PadForge's own words.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var PAGE = "Views/PadPage.xaml", WIN = "Views/ShiftActivatorDialog.xaml";
    var out = B.result(WIN);
    var slot = args.slot || 1;
    // The test layer's name, then the name typed before Cancel.
    var NAME = "PageCheckW", OTHER = "PageCheckX";
    var DELAY = 150, HEX = "336699";
    var pad = null, made = false, masks = [], mask = null, tabs0 = 0, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function many(n, one, more) { return n + " " + (n === 1 ? one : more); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function tabsNow() { return list(now().LayerTabs).map(deref).filter(Boolean); }
    function tabOf(m) { return tabsNow().filter(function (t) { return t.LayerMask === m; })[0] || null; }
    function win() { var w = deref(now().ShiftDialog); return w && typeof w === "object" && w.$id !== undefined ? M.byId(w.$id) : null; }
    function pk() { var p = deref(now().IconPicker); return p && typeof p === "object" ? p : null; }
    function confirmOpen() { var c = deref(now().ConfirmDialog); return c && typeof c === "object" ? c : null; }
    function record(file, line, check) { out.records.push({ file: file, line: line, check: check }); }

    // What a fresh connection reads.
    function fDeref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function fWin(f) { var w = fDeref(f, f.get(pad.$id, "ShiftDialog")); return w && typeof w === "object" ? w : null; }
    function fTab(f, m) {
        return list(f.get(pad.$id, "LayerTabs")).map(function (t) { return fDeref(f, t); }).filter(function (t) { return t && t.LayerMask === m; })[0] || null;
    }
    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }

    function q(sel) { return document.querySelector(sel); }
    function dlg() { return q(".sh-dialog"); }
    function inDlg(sel) { var d = dlg(); return d ? d.querySelector(sel) : null; }
    function nameBox() { return inDlg(".sh-name"); }
    function saveButton() { return inDlg(".pr-dlg-foot .ember-primary.pr-dlg-button"); }
    function cancelButton() { return inDlg(".pr-dlg-foot .pr-dlg-button:not(.ember-primary)"); }
    function hintLine() { return inDlg(".sh-hint"); }
    function rowOf(words) {
        var d = dlg();
        return d ? [].filter.call(d.querySelectorAll(".setting-row"), function (r) {
            var lab = r.querySelector(".pr-dlg-label");
            return shown(r) && lab && lab.textContent === words;
        })[0] || null : null;
    }
    function tabButton(m) {
        var all = document.querySelectorAll("button.segment[data-mask]");
        for (var i = 0; i < all.length; i++) if (all[i].getAttribute("data-mask") === m) return all[i];
        return null;
    }
    function menuItems() { var p = q(".kit-menu-popup"); return p ? [].slice.call(p.querySelectorAll(".kit-menu > .kit-menu-item")) : []; }
    function where() {
        var a = document.activeElement;
        return !a || a === document.body ? "no control" : (a.className || a.tagName);
    }

    // The sets and calls the page sends while act runs, in order, each
    // through padforge.model, which the page's parts look up on each call
    // (pages/pad-kit.js, Source).
    async function heard(act) {
        var ownSet = M.set, ownInvoke = M.invoke, got = [];
        M.set = function (obj, prop, value) { got.push({ op: "set", id: obj && obj.$id, prop: prop, value: value }); return ownSet.apply(this, arguments); };
        M.invoke = function (obj, command, arg) { got.push({ op: "invoke", id: obj && obj.$id, command: command, arg: arg }); return ownInvoke.apply(this, arguments); };
        try { await act(); } finally { M.set = ownSet; M.invoke = ownInvoke; }
        return got;
    }
    function said(got) { return got.map(function (g) { return g.op === "set" ? "set " + g.prop : g.command; }).join(", "); }

    // A press on a button: the browser gives it the keyboard, the part that
    // held the keyboard loses it, and then the click comes. A page that is
    // not the active window raises no blur, so it is raised here, as the
    // kit's leave does.
    async function press(node, what) {
        B.reachable(node, what);
        var had = document.activeElement, left = false;
        function seen() { left = true; }
        var other = !!had && had !== node && had !== document.body;
        if (other) had.addEventListener("blur", seen);
        node.focus();
        await B.sleep(0);
        if (other) {
            had.removeEventListener("blur", seen);
            if (!left) had.dispatchEvent(new FocusEvent("blur", { relatedTarget: node }));
        }
        B.click(node, what);
    }

    // A right press on a tab, as layer-tabs.js raises one: the press and
    // the release, then the context menu at the pointer.
    async function rightPress(node, what) {
        B.reachable(node, what);
        var r = node.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        var target = document.elementFromPoint(x, y);
        var o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 2 };
        target.dispatchEvent(new MouseEvent("mousedown", Object.assign({ buttons: 2 }, o)));
        target.dispatchEvent(new MouseEvent("mouseup", Object.assign({ buttons: 0 }, o)));
        target.dispatchEvent(new MouseEvent("contextmenu", Object.assign({ buttons: 0 }, o)));
        await B.waitFor(function () { return menuItems().length === 6; }, 3000, "the menu after " + what);
        await B.sleep(250);
    }

    // The window shown: the box's ShiftDialog on the page's model and the
    // page's window with the box's title.
    async function windowShown(what) {
        var w = await B.waitFor(win, 8000, "the pad's ShiftDialog on the page's model after " + what);
        await B.waitFor(function () {
            var t = inDlg(".pr-dlg-title");
            return shown(dlg()) && shown(nameBox()) && t && t.textContent === win().Title;
        }, 5000, "the window to show after " + what);
        return w;
    }
    async function windowClosed(what) {
        await B.waitFor(function () { return !now().ShiftDialog; }, 8000, "the pad's ShiftDialog null on the page's model after " + what);
        await B.waitFor(function () { return !dlg(); }, 3000, "the window to go after " + what);
        await boxReads("after " + what, function (f) { if (fWin(f)) return "still reads the window open"; });
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        pad = padOf(root);
        if (!pad) {
            if (slot !== 1 || list(root.Pads).length) throw new Error("slot " + slot + " is not listed");
            B.step("slot 1");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
            made = true;
        }
        tabs0 = tabsNow().length;
        if (tabsNow().some(function (t) { return t.IsBase !== true; })) throw new Error("the slot holds layers before the run");
        if (win()) throw new Error("a Shift Layer window is open before the run");
        out.notes.push((made ? "the run made the slot" : "the slot was there") + ", with " + many(tabs0, "layer tab", "layer tabs"));
        location.hash = "#/pad/" + slot;
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[0];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Buttons section");
        var views = await B.waitFor(function () { var t = q(".pm-lead > .segment-track"); return t && shown(t.children[1]) && t; }, 8000, "Picture and List");
        B.click(views.children[1], "List");
        var add = await B.waitFor(function () { var b = q(".pm-addlayer"); return shown(b) && !b.disabled && b; }, 8000, "Add Layer with the list");

        // Add Layer (PadPage.xaml 3103): AddShiftLayer_Click on the slot, and
        // the window opens with its name selected.
        B.step("Add Layer");
        var g0 = await heard(function () { return press(add, "Add Layer"); });
        var calls0 = g0.filter(function (g) { return g.op === "invoke"; });
        if (calls0.length !== 1 || calls0[0].command !== "AddShiftLayer_Click" || calls0[0].id !== pad.$id || calls0[0].arg !== undefined) throw new Error("Add Layer sent " + said(g0) + ", not one AddShiftLayer_Click on the slot");
        var w0 = await windowShown("Add Layer");
        var name = nameBox(), name0 = name.value;
        if (!name0 || name0 !== w0.LayerNameBoxText) throw new Error("the name box holds " + text(name0) + ", not the box's LayerNameBoxText");
        await B.waitFor(function () { return document.activeElement === nameBox(); }, 3000, "the name box to hold the keyboard");
        if (name.selectionStart !== 0 || name.selectionEnd !== name0.length) throw new Error("the name box's text is not selected as the window opens");
        await boxReads("after Add Layer", function (f) {
            var w = fWin(f);
            if (!w) return "reads no window";
            if (w.LayerNameBoxText !== name0) return "reads another name in the window";
            if (w.DeleteLayerButtonVisible === true) return "reads Delete Layer shown for a new layer";
        });
        if (shown(inDlg(".sh-delete"))) throw new Error("the page shows Delete Layer for a new layer");
        record(PAGE, 3103, "Add Layer, shown with the list, sends AddShiftLayer_Click on the slot: the pad's ShiftDialog opens, read on a fresh connection, and the page shows the window " +
            "titled " + text(w0.Title) + " with the box's default name in its box, selected and holding the keyboard, and no Delete Layer");

        // Save with the name emptied (83, 109): the name hint, and the
        // keyboard on the name.
        B.step("an emptied name");
        name.focus();
        name.value = "";
        name.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
        var g1 = await heard(function () { return press(saveButton(), "Save"); });
        if (said(g1) !== "set LayerNameBoxText, SaveButton_Click" || g1[0].value !== "") throw new Error("Save with the name emptied sent " + said(g1) + ", not the emptied name and then SaveButton_Click");
        await B.waitFor(function () { var w = win(); return w && w.HintTextVisible === true && !!w.HintTextText; }, 8000, "the name hint on the page's model");
        var hintName = win().HintTextText;
        await B.waitFor(function () { return shown(hintLine()) && hintLine().textContent === hintName; }, 3000, "the name hint to show");
        await B.waitFor(function () { return document.activeElement === nameBox(); }, 3000, "the keyboard on the name after the name hint, not on " + where());
        await boxReads("after Save with the name emptied", function (f) {
            var w = fWin(f);
            if (!w || w.HintTextVisible !== true || w.HintTextText !== hintName) return "reads the window without the name hint";
            if (w.LayerNameBoxText !== "") return "reads the name " + text(w.LayerNameBoxText);
        });

        // A name and Enter in its box: the name goes first, then Save, which
        // asks for an input in Hold and moves the keyboard to the picker.
        B.step("a name and Enter");
        name.focus();
        name.value = NAME;
        name.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: NAME }));
        var took;
        var g2 = await heard(async function () { took = await B.press(name, "Enter", "the name box"); });
        if (!took) throw new Error("Enter in the name box was left to the browser");
        if (said(g2) !== "set LayerNameBoxText, SaveButton_Click" || g2[0].value !== NAME) throw new Error("Enter in the name box sent " + said(g2) + ", not the name and then SaveButton_Click");
        await B.waitFor(function () { var w = win(); return w && w.HintTextVisible === true && !!w.HintTextText && w.HintTextText !== hintName; }, 8000, "the input hint on the page's model");
        var hintInput = win().HintTextText;
        var chip = inDlg("select.sh-input-chip");
        await B.waitFor(function () { return shown(hintLine()) && hintLine().textContent === hintInput; }, 3000, "the input hint to show");
        await B.waitFor(function () { return document.activeElement === chip.boxCombo.box; }, 3000, "the keyboard on the input picker after the input hint, not on " + where());
        await boxReads("after Enter in the name box", function (f) {
            var w = fWin(f);
            if (!w || w.HintTextText !== hintInput) return "reads the window without the input hint";
            if (w.LayerNameBoxText !== NAME) return "reads the name other than the one typed";
            if (w.InputPlaceholderVisible !== true) return "reads an input picked";
        });
        record(WIN, 109, "the name box opens on the box's default name, selected. Emptied, Save sends the empty name and then SaveButton_Click: HintText " + text(hintName) +
            " shows and the box takes the keyboard back. A name typed with Enter sends the name and then SaveButton_Click: LayerNameBoxText the name and HintText " + text(hintInput) +
            ", read on a fresh connection, and the keyboard goes to the input picker");

        // The first input the picker lists (123).
        B.step("an input");
        var words = await B.comboPick(chip, function () { return true; }, "the input picker");
        await B.waitFor(function () { var w = win(); return w && w.InputPlaceholderVisible === false && !!deref(w.InputComboSelectedItem); }, 8000, "the picked input on the page's model");
        var pickedName = deref(win().InputComboSelectedItem).DisplayName;
        if (pickedName !== words) throw new Error("the picker shows " + text(words) + " where the box holds " + text(pickedName));
        await boxReads("after the input", function (f) {
            var w = fWin(f), it = w && fDeref(f, w.InputComboSelectedItem);
            if (!w || w.InputPlaceholderVisible !== false) return "reads Choose an Input over the picker";
            if (!it || it.DisplayName !== words) return "reads another input picked";
        });
        if (B.comboShows(chip) !== words) throw new Error("the picker's box shows " + text(B.comboShows(chip)));
        record(WIN, 123, "the input picker's first item sends the item: InputComboSelectedItem that input and InputPlaceholderVisible false, read on a fresh connection, and the picker's box shows its name");

        // The icon (96): the icon picker opens from the icon button, an
        // emoji closes it, and the window shows the emoji.
        B.step("the icon");
        var icon = inDlg(".sh-icon-button");
        var glyphWas = win().IconPickerGlyphText;
        var g3 = await heard(function () { return press(icon, "the icon button"); });
        if (said(g3) !== "IconPickerButton_Click" || g3[0].id !== w0.$id) throw new Error("the icon button sent " + said(g3) + ", not IconPickerButton_Click on the window");
        await B.waitFor(function () { return !!pk(); }, 8000, "the pad's IconPicker on the page's model");
        var tiles = await B.waitFor(function () {
            var t = [].slice.call(document.querySelectorAll(".icon-picker-layer > .icon-picker .icon-picker-emoji .icon-picker-grid > .icon-picker-tile"));
            return t.length && t;
        }, 5000, "the picker's emoji");
        var tile = tiles.filter(function (t) { var a = t.getAttribute("aria-label"); return a && a !== glyphWas; })[0];
        if (!tile) throw new Error("the picker holds no emoji the run can pick");
        var glyph = tile.getAttribute("aria-label");
        B.click(tile, "emoji " + (tiles.indexOf(tile) + 1));
        await B.waitFor(function () { return !pk(); }, 8000, "the pad's IconPicker null after the emoji");
        await B.waitFor(function () { var w = win(); return w && w.IconPickerGlyphText === glyph; }, 8000, "the emoji on the window");
        await B.waitFor(function () { var gl = inDlg(".sh-icon-glyph"); return shown(gl) && gl.textContent === glyph; }, 3000, "the icon button to show the emoji");
        await B.waitFor(function () { return document.activeElement === inDlg(".sh-icon-button"); }, 3000, "the keyboard back on the icon button, not on " + where());
        await boxReads("after the emoji", function (f) {
            var w = fWin(f);
            if (!w || w.IconPickerGlyphText !== glyph || w.IconPickerGlyphVisible !== true) return "reads the window without the emoji";
            if (f.get(pad.$id, "IconPicker")) return "reads the picker open";
        });
        record(WIN, 96, "the icon button sends IconPickerButton_Click on the window, which opens the pad's IconPicker. Emoji " + (tiles.indexOf(tile) + 1) + " of " + tiles.length +
            " closes it: IconPickerGlyphText that emoji, read on a fresh connection, the button shows it and takes the keyboard back");

        // More (208), then Toggle (216): the rows Toggle shows.
        B.step("More");
        var toggle = inDlg(".pr-dlg-more-toggle");
        if (win().ShiftMoreIsExpanded !== true) {
            var g4 = await heard(function () { return press(toggle, "More"); });
            if (said(g4) !== "set ShiftMoreIsExpanded" || g4[0].value !== true) throw new Error("More sent " + said(g4));
            await B.waitFor(function () { return win().ShiftMoreIsExpanded === true; }, 8000, "ShiftMoreIsExpanded on the page's model");
            await boxReads("after More", function (f) { if (fWin(f).ShiftMoreIsExpanded !== true) return "reads More closed"; });
            record(WIN, 208, "More sends ShiftMoreIsExpanded true, read on a fresh connection, and the page shows the rows under it");
        } else {
            out.skipped.push({ line: 208, why: WIN + ": the window opened with More open" });
        }
        await B.waitFor(function () { return shown(rowOf("Mode")); }, 3000, "the Mode row");
        B.step("Toggle");
        var modes = list(win().ModeComboItems).map(deref);
        var at = modes.map(function (m) { return m && m.Value; }).indexOf("Toggle");
        if (at < 0) throw new Error("the mode picker lists no Toggle: " + text(modes.map(function (m) { return m && m.Value; })));
        var modeSelect = rowOf("Mode").querySelector("select");
        var modeWords = await B.comboPick(modeSelect, function (o) { return o.value === String(at); }, "the mode picker");
        await B.waitFor(function () { var w = win(); return w.ModeComboSelectedValue === "Toggle" && w.AutoCancelRowVisible === true; }, 8000, "Toggle on the page's model");
        await B.waitFor(function () { return shown(rowOf("Auto-Cancel After Inactivity")); }, 3000, "the Auto-Cancel row");
        await boxReads("after Toggle", function (f) {
            var w = fWin(f);
            if (w.ModeComboSelectedValue !== "Toggle") return "reads the mode " + text(w.ModeComboSelectedValue);
            if (w.AutoCancelRowVisible !== true) return "reads Auto-Cancel hidden";
        });
        record(WIN, 216, "the mode picker's " + text(modeWords) + " sends ModeComboSelectedValue Toggle: the mode and AutoCancelRowVisible true, read on a fresh connection, and the page shows Auto-Cancel After Inactivity");
        // The two values, one row over the other, and their units end at one
        // place.
        var ends = ["Delay", "Auto-Cancel After Inactivity"].map(function (words) {
            var r = rowOf(words);
            return [r.querySelector(".sh-value-edit").getBoundingClientRect().right, r.querySelector(".sh-unit").getBoundingClientRect().right];
        });
        if (Math.abs(ends[0][0] - ends[1][0]) > 0.6 || Math.abs(ends[0][1] - ends[1][1]) > 0.6)
            throw new Error("Delay's value and unit end at " + ends[0].join(" and ") + ", Auto-Cancel's at " + ends[1].join(" and "));

        // The delay typed in its box (332), written as the box loses the
        // keyboard.
        B.step("the delay");
        var delayBox = rowOf("Delay").querySelector(".sh-value-edit");
        var g5 = await heard(function () { return B.typeThenLeave(delayBox, String(DELAY), "the delay's box"); });
        if (said(g5) !== "set DelaySliderValue" || g5[0].value !== DELAY) throw new Error("the delay's box sent " + said(g5) + " " + text(g5.map(function (g) { return g.value; })));
        await B.waitFor(function () { return win().DelaySliderValue === DELAY; }, 8000, "DelaySliderValue on the page's model");
        await boxReads("after the delay", function (f) { if (fWin(f).DelaySliderValue !== DELAY) return "reads the delay " + text(fWin(f).DelaySliderValue); });
        record(WIN, 332, "the delay typed in its box goes as the box loses the keyboard: DelaySliderValue " + DELAY + ", read on a fresh connection");

        // A hex color (417), applied as its box loses the keyboard.
        B.step("the color");
        var hex = inDlg(".sh-hex");
        var g6 = await heard(function () { return B.typeThenLeave(hex, HEX, "the hex box"); });
        if (said(g6) !== "set ColorHexBoxText, ColorHexBox_LostFocus" || g6[0].value !== HEX) throw new Error("the hex box sent " + said(g6));
        await B.waitFor(function () { var w = win(); return w.ColorPickerRed === 0x33 && w.ColorPickerGreen === 0x66 && w.ColorPickerBlue === 0x99; }, 8000, "the color on the page's model");
        await boxReads("after the color", function (f) {
            var w = fWin(f);
            if (w.ColorPickerRed !== 0x33 || w.ColorPickerGreen !== 0x66 || w.ColorPickerBlue !== 0x99) return "reads the color " + text([w.ColorPickerRed, w.ColorPickerGreen, w.ColorPickerBlue]);
            if (String(w.ColorHexBoxText).toUpperCase() !== HEX) return "reads the hex " + text(w.ColorHexBoxText);
        });
        if (hex.value.toUpperCase() !== HEX) throw new Error("the hex box shows " + text(hex.value));
        record(WIN, 417, "the hex box's text goes with ColorHexBox_LostFocus as the box loses the keyboard: red, green and blue 51, 102 and 153 and the hex as typed, read on a fresh connection");

        // Save (83): the window closes, and the slot shows the new layer.
        B.step("Save");
        var g7 = await heard(function () { return press(saveButton(), "Save"); });
        if (said(g7) !== "SaveButton_Click") throw new Error("Save sent " + said(g7));
        await windowClosed("Save");
        mask = await B.waitFor(function () {
            var m = now().ActiveLayerMask;
            return m && m !== "Base" && !!tabOf(m) && tabOf(m).LayerName === NAME && m;
        }, 8000, "the new layer shown");
        masks.push(mask);
        await boxReads("after Save", function (f) {
            var t = fTab(f, mask);
            if (!t || t.LayerName !== NAME) return "reads no tab with the typed name";
            if (String(t.Color).toUpperCase().indexOf(HEX) < 0) return "reads the tab's color " + text(t.Color);
            if (f.get(pad.$id, "ActiveLayerMask") !== mask) return "reads the slot on another layer";
        });
        await B.waitFor(function () { var b = tabButton(mask); return shown(b) && b.textContent === NAME; }, 3000, "the new layer's tab");
        await B.waitFor(function () { return document.activeElement === q(".pm-addlayer"); }, 3000, "the keyboard back on Add Layer, not on " + where());
        record(WIN, 83, "Save first shows HintText " + text(hintName) + " with the name emptied and " + text(hintInput) + " with no input, each with the window open, " +
            "then with a name, an input, an emoji, Toggle, the delay and a hex color closes the window: the slot shows a new layer whose tab reads the name and the color, " +
            "read on a fresh connection. The keyboard goes back to Add Layer");

        // Configure on the new layer's tab: the saved values, Delete Layer
        // shown and enabled, then a name typed and Cancel (81).
        B.step("Configure");
        await rightPress(tabButton(mask), "a right press on the new layer's tab");
        var g8 = await heard(function () { B.click(menuItems()[0], "Configure Activator"); });
        if (said(g8) !== "ShiftLayer_Configure_Click" || !g8[0].arg || g8[0].arg.mask !== mask) throw new Error("Configure Activator sent " + said(g8) + ", not ShiftLayer_Configure_Click with the tab's mask");
        var w1 = await windowShown("Configure Activator");
        await B.waitFor(function () { return nameBox().value === NAME; }, 3000, "the saved name in the window");
        await boxReads("after Configure Activator", function (f) {
            var w = fWin(f);
            if (!w) return "reads no window";
            if (w.LayerNameBoxText !== NAME || w.ModeComboSelectedValue !== "Toggle" || w.DelaySliderValue !== DELAY) return "reads other values than were saved";
            if (String(w.ColorHexBoxText).toUpperCase() !== HEX || w.IconPickerGlyphText !== glyph) return "reads another color or icon than were saved";
            if (w.DeleteLayerButtonVisible !== true) return "reads Delete Layer hidden";
        });
        var del = inDlg(".sh-delete");
        if (!shown(del) || del.disabled) throw new Error("Delete Layer is not shown enabled in the window of a saved layer");
        B.step("Cancel");
        name = nameBox();
        name.focus();
        name.value = OTHER;
        name.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: OTHER }));
        var g9 = await heard(function () { return press(cancelButton(), "Cancel"); });
        if (said(g9) !== "set LayerNameBoxText, Cancel") throw new Error("a name typed and Cancel sent " + said(g9));
        await windowClosed("Cancel");
        await boxReads("after Cancel", function (f) { var t = fTab(f, mask); if (!t || t.LayerName !== NAME) return "reads the layer renamed"; });
        record(WIN, 81, "Configure Activator on the layer's tab opens the window on the saved name, mode, delay, color and emoji, with Delete Layer shown and enabled. " +
            "A name typed there goes to the box as the name loses the keyboard, and Cancel closes the window: the layer's name as saved, read on a fresh connection");

        // Escape in the window closes it the same way.
        B.step("Escape");
        await rightPress(tabButton(mask), "a second right press on the new layer's tab");
        B.click(menuItems()[0], "Configure Activator");
        await windowShown("Configure Activator, a second time");
        var tookEsc;
        var g10 = await heard(async function () { tookEsc = await B.press(nameBox(), "Escape", "the name box"); });
        if (!tookEsc) throw new Error("Escape in the window was left to the browser");
        if (said(g10) !== "Cancel") throw new Error("Escape sent " + said(g10));
        await windowClosed("Escape");
        out.notes.push("Escape in the window's name box sends Cancel, and a fresh connection reads the window closed");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (pad && M.byId(pad.$id)) {
                var p0 = pk();
                if (p0) {
                    M.invoke(p0, "Dismiss");
                    await B.waitFor(function () { return !pk(); }, 8000, "the open icon picker to close");
                    out.notes.push("clean-up: an open icon picker was dismissed");
                }
                var w9 = win();
                if (w9) {
                    M.invoke(w9, "Cancel");
                    await B.waitFor(function () { return !now().ShiftDialog; }, 8000, "the window's clean-up");
                    out.notes.push("clean-up: an open Shift Layer window was canceled");
                }
                var c0 = confirmOpen();
                if (c0) {
                    M.invoke(c0, "Cancel");
                    await B.waitFor(function () { return !now().ConfirmDialog; }, 5000, "the confirm's clean-up");
                    out.notes.push("clean-up: an open confirm was canceled");
                }
                // A layer Save added that the run did not get to know.
                tabsNow().forEach(function (t) { if (t.IsBase !== true && t.LayerName === NAME && masks.indexOf(t.LayerMask) < 0) masks.push(t.LayerMask); });
                var left = masks.filter(function (m) { return !!tabOf(m); });
                if (left.length) {
                    if (now().ActiveLayerMask !== "Base") {
                        M.set(now(), "ActiveLayerMask", "Base");
                        await B.waitFor(function () { return now().ActiveLayerMask === "Base"; }, 8000, "Base shown before the deletes");
                    }
                    for (var i = left.length - 1; i >= 0; i--) {
                        var mk = left[i];
                        M.invoke(now(), "ShiftLayer_Delete_Click", { mask: mk });
                        var cd = await B.waitFor(confirmOpen, 8000, "the confirm for a layer's delete");
                        M.invoke(cd, "ActionButton_Click");
                        await B.waitFor(function () { return !tabOf(mk) && !now().ConfirmDialog; }, 8000, "a layer's delete");
                    }
                    var fl = await B.fresh();
                    out.notes.push("clean-up: " + many(left.length, "test layer", "test layers") + " deleted with Base shown, and a fresh connection reads " +
                        many(list(fl.get(pad.$id, "LayerTabs")).length, "layer tab", "layer tabs") + ", " + tabs0 + " at the start");
                }
            }
            if (made && pad && M.byId(pad.$id)) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot - 1 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f9 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + many(list((f9.obj(M.root().$id) || {}).Pads).length, "pad", "pads"));
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
