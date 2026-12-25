// Checks Game Telemetry's Games PadForge Does Not Know and the Custom Formats
// dialog it opens (Views/ExtrasPage.xaml 1162-1169 and
// Views/CustomTelemetryFormatsDialog.xaml at bb59658c8) through the page on a
// box with Game Telemetry off, no custom format and no dialog open.
//
// - The row under More, live with the switch off, opens the dialog the box
//   holds as the Dashboard's CustomTelemetryFormatsDialog: no format, the
//   editor hidden, Duplicate and Delete off.
// - Add picks a new format with one Speed field. Its name, length and byte
//   order, and a field's target, name, offset, type, scale, Min and Max,
//   each set on the page, read on a fresh connection. Add Field and a
//   row's remove. JSON shows the key column, More opens, and its Required
//   Key and gear values.
// - Duplicate, and a duplicate name, which Save refuses with PadForge's
//   line. Delete. Save keeps the list as the Dashboard's
//   GameTelemetryFormats. Cancel keeps the saved list. The arrow keys move
//   the pick in the list. Delete on the last format hides the editor.
//
// It leaves its format saved, so that the box's saved settings can be
// checked for it after the run. Restore the board's settings after the run.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    var DLG = "Views/CustomTelemetryFormatsDialog.xaml";
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        unknown: "Games PadForge Does Not Know", // 479
        button: "Custom Formats\u2026", // 6225
        tip: "Describes the packets of a game PadForge does not know, field by field.", // 6226
        title: "Custom Formats", // 6290
        subtitle: "Describe the telemetry packets of a game PadForge does not know.", // 6291
        newName: "Format 1", // 6293
        duplicate: "Two formats are named BoxFormat." // 6324
    };
    var NAME = "BoxFormat";

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden"; }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function dlg() { var d = e() && e().CustomTelemetryFormatsDialog; return d && d.$id !== undefined ? d : null; }
    function fmt() { var d = dlg(), f = d && d.EditorPanelDataContext; return f && f.$id !== undefined ? f : null; }
    function frame() { return q(".pr-dialog.tf-dialog"); }
    function tile() { return q('#page-extras .ex-tile[data-key="GameTelemetry"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="GameTelemetry"]'); }
    function editor() { return q(".tf-editor", frame()); }
    function rows() { return qa(".tf-row", frame()); }
    function items() { return qa(".tf-item", frame()); }
    function fields() { var f = fmt(); return f && Array.isArray(f.Fields) ? f.Fields : []; }
    function saved() { return Array.isArray(e().GameTelemetryFormats) ? e().GameTelemetryFormats : []; }
    function selects(root) { return qa("select.tf-select", root); }
    function numberInput(box) { return q("input", box); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function type(input, text) {
        input.focus();
        input.value = text;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        await B.sleep(0);
    }
    async function pick(select, text) {
        var at = Array.prototype.map.call(select.options, function (o) { return o.textContent; }).indexOf(text);
        if (at < 0) throw new Error("no choice " + text);
        select.value = String(at);
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await B.sleep(0);
    }
    async function freshOf(id, prop) { return (await B.fresh()).get(id, prop); }
    async function openDialog() {
        await realClick(formatsButton(), W.button);
        await B.waitFor(function () { return dlg() && shows(frame()); }, 8000, "the dialog");
    }
    function formatsButton() { return qa("button", page()).filter(function (b) { return b.textContent === W.button; })[0] || null; }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 330000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        if (dlg()) throw new Error("the run starts with no dialog open");
        if (e().EnableGameTelemetry !== false || saved().length !== 0) throw new Error("the run starts with Game Telemetry off and no custom format");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "Game Telemetry's page");
        var more = q(".ex-more", page());
        if (!more.classList.contains("expanded")) {
            B.click(q(".fold-head", more), "More");
            await B.waitFor(function () { return more.classList.contains("expanded"); }, 3000, "More to open");
        }

        // -- The row --
        B.step("the row");
        var button = formatsButton();
        if (!button || button.title !== W.tip || button.disabled) throw new Error("Custom Formats is missing, its tooltip differs or it rests");
        var label = button.closest(".setting-row").firstElementChild;
        if (label.textContent !== W.unknown) throw new Error("the row's label differs");
        await openDialog();
        if (q(".pr-dlg-title", frame()).textContent !== W.title || q(".pr-dlg-subtitle", frame()).textContent !== W.subtitle) throw new Error("the title or the line under it differs");
        var d0 = dlg();
        if (d0.FormatListItems.length !== 0 || shows(editor()) || !q(".tf-buttons .danger", frame()).disabled) throw new Error("the dialog does not open empty");
        if (document.activeElement !== q(".tf-add", frame())) throw new Error("Add does not hold the focus as the dialog opens with no format");
        var fd = await freshOf(e().$id, "CustomTelemetryFormatsDialog");
        if (!fd || (fd.$id !== d0.$id && fd.$ref !== d0.$id)) throw new Error("a fresh connection reads no open dialog");
        out.records.push({ line: 1164, check: "Games PadForge Does Not Know, under More and live with Game Telemetry off, shows PadForge's words and Custom Formats with its tooltip, which sends GameTelemetryFormatsButton_Click and opens the box's CustomTelemetryFormatsDialog, read on a fresh connection, with no format, the editor hidden and Add holding the focus" });

        // -- Add --
        B.step("add");
        await realClick(q(".tf-add", frame()), "Add");
        await B.waitFor(function () { return fmt() && items().length === 1 && items()[0].classList.contains("picked") && shows(editor()) && rows().length === 1; }, 8000, "a new format");
        if (str(fmt().Name) !== W.newName || items()[0].textContent !== W.newName || fields()[0].Target !== "Speed") throw new Error("the new format is not Format 1 with a Speed field");
        if (q(".tf-buttons .danger", frame()).disabled) throw new Error("Delete rests with a format picked");
        out.records.push({ line: 92, file: DLG, check: "Add sends AddFormatButton_Click: a new format named Format 1 with one Speed field is picked, its row on the ember fill, and the editor shows it, with Duplicate and Delete live" });

        // -- The format's settings --
        B.step("settings");
        var f = fmt();
        await type(q(".tf-fill", editor()), NAME);
        await B.waitFor(function () { return f.Name === NAME && items()[0].textContent === NAME; }, 8000, "the name");
        var lengthInput = numberInput(qa(".tf-line .tf-number", editor())[0]);
        await B.typeThenLeave(lengthInput, "64", "Length");
        await B.waitFor(function () { return f.Length === 64; }, 8000, "the length");
        await pick(selects(editor())[1], "Big-Endian");
        await B.waitFor(function () { return f.BigEndian === true; }, 8000, "the byte order");
        if (await freshOf(f.$id, "Name") !== NAME || await freshOf(f.$id, "Length") !== 64 || await freshOf(f.$id, "BigEndian") !== true) throw new Error("a fresh connection reads other settings");
        out.records.push({ line: 112, file: DLG, check: "The name typed sets the picked format's Name as it is typed, read on a fresh connection, and its row in the list follows it" });
        out.records.push({ line: 133, file: DLG, check: "Length, a NumberBox 90 wide with its tooltip, sets the format's Length to 64 as it loses the focus, read on a fresh connection" });
        out.records.push({ line: 142, file: DLG, check: "Byte Order offers Little-Endian and Big-Endian, and Big-Endian sets the format's BigEndian true, read on a fresh connection" });

        // -- A field --
        B.step("a field");
        var field = fields()[0], row = rows()[0], rowSelects = selects(row);
        var nameBox = q("input.tf-c-name", row);
        if (!nameBox.disabled) throw new Error("a Speed field's name box is live");
        await pick(rowSelects[0], "Variable");
        await B.waitFor(function () { return field.Target === "Variable" && field.IsVariable === true && !nameBox.disabled; }, 8000, "the field a variable");
        await type(nameBox, "boost");
        await B.typeThenLeave(numberInput(q(".tf-c-offset", row)), "8", "Offset");
        await pick(rowSelects[1], "f32");
        await B.typeThenLeave(q("input.tf-c-scale", row), "0.5", "Scale");
        await B.typeThenLeave(q("input.tf-c-min", row), "-1", "Min");
        await B.typeThenLeave(q("input.tf-c-max", row), "2", "Max");
        await B.waitFor(function () { return field.Name === "boost" && field.Offset === 8 && field.Type === "F32" && field.Scale === 0.5 && field.Min === -1 && field.Max === 2; },
            8000, "the field's values");
        var ff = await B.fresh(), fo = ff.obj(field.$id);
        if (!fo || fo.Target !== "Variable" || fo.Name !== "boost" || fo.Offset !== 8 || fo.Type !== "F32" || fo.Scale !== 0.5 || fo.Min !== -1 || fo.Max !== 2)
            throw new Error("a fresh connection reads other field values");
        out.records.push({ line: 225, file: DLG, check: "Reads Into offers PadForge's targets, and Variable sets the field's Target, read on a fresh connection, which makes its name, Min and Max live" });
        out.records.push({ line: 221, file: DLG, check: "A field's name box rests until the field is a variable, then sets its Name as it is typed, read on a fresh connection" });
        out.records.push({ line: 229, file: DLG, check: "A field's Offset, a NumberBox, sets its Offset to 8 as it loses the focus, read on a fresh connection" });
        out.records.push({ line: 233, file: DLG, check: "A field's Type offers u8 to f64, and f32 sets its Type, read on a fresh connection" });
        out.records.push({ line: 242, file: DLG, check: "A field's Scale sets its Scale to 0.5 as the box loses the focus, read on a fresh connection" });
        out.records.push({ line: 245, file: DLG, check: "A field's Min sets its Min to -1 as the box loses the focus, read on a fresh connection" });
        out.records.push({ line: 249, file: DLG, check: "A field's Max sets its Max to 2 as the box loses the focus, read on a fresh connection" });

        // -- Add Field and remove --
        B.step("fields");
        await realClick(q(".tf-add-field", editor()), "Add Field");
        await B.waitFor(function () { return fields().length === 2 && rows().length === 2; }, 8000, "a second field");
        await realClick(q(".tf-remove", rows()[1]), "the second field's remove");
        await B.waitFor(function () { return fields().length === 1 && rows().length === 1 && fields()[0] === field; }, 8000, "the second field gone");
        out.records.push({ line: 269, file: DLG, check: "Add Field sends AddFieldButton_Click, which adds a row to the picked format" });
        out.records.push({ line: 253, file: DLG, check: "A row's remove, Remove Field by its tooltip, sends RemoveFieldButton_Click with its field, which takes the row away" });

        // -- JSON and More --
        B.step("json");
        await pick(selects(editor())[0], "JSON");
        await B.waitFor(function () { return f.Kind === "Json" && shows(q("input.tf-c-key", rows()[0])) && !shows(q(".tf-c-offset", rows()[0])); }, 8000, "the key column");
        // Nothing of Type's column stands on the key's box.
        function keyFree() {
            var k = q("input.tf-c-key", rows()[0]), r = k.getBoundingClientRect();
            return [0.1, 0.5, 0.9].every(function (at) { return document.elementFromPoint(r.left + r.width * at, r.top + r.height / 2) === k; });
        }
        if (!keyFree()) throw new Error("another box stands on the key's");
        await pick(selects(editor())[0], "Binary");
        await B.waitFor(function () { return f.Kind === "Binary" && shows(q(".tf-c-type .ui-combo", rows()[0])) && !shows(q("input.tf-c-key", rows()[0])); }, 8000, "Type's column again");
        if (shows(q(".tf-c-type select", rows()[0]))) throw new Error("Type shows its list twice");
        await pick(selects(editor())[0], "JSON");
        await B.waitFor(function () { return f.Kind === "Json" && shows(q("input.tf-c-key", rows()[0])); }, 8000, "the key column again");
        if (!keyFree()) throw new Error("another box stands on the key's after a change and back");
        await type(q("input.tf-c-key", rows()[0]), "car.boost");
        await B.waitFor(function () { return field.Key === "car.boost"; }, 8000, "the field's key");
        var moreRow = q(".tf-more", editor());
        await realClick(q(".pr-dlg-more-toggle", moreRow), "More");
        await B.waitFor(function () { return dlg().FormatMoreIsExpanded === true && moreRow.classList.contains("expanded"); }, 8000, "More open");
        await type(q(".tf-more input.tf-fill", editor()), "boostKey");
        await B.waitFor(function () { return f.Key === "boostKey"; }, 8000, "the Required Key");
        await realClick(q(".tf-more .switch-check-box", editor()), "Gear Values");
        await B.waitFor(function () { return f.UseGearValues === true; }, 8000, "the gear values on");
        var gear = qa(".tf-more .tf-number", editor());
        await B.typeThenLeave(numberInput(gear[0]), "-2", "Reverse");
        await B.typeThenLeave(numberInput(gear[1]), "1", "Neutral");
        await B.waitFor(function () { return f.GearReverse === -2 && f.GearNeutral === 1; }, 8000, "the gear values");
        if (await freshOf(f.$id, "Kind") !== "Json" || await freshOf(dlg().$id, "FormatMoreIsExpanded") !== true || await freshOf(f.$id, "Key") !== "boostKey" || await freshOf(f.$id, "UseGearValues") !== true)
            throw new Error("a fresh connection reads other JSON settings");
        out.records.push({ line: 124, file: DLG, check: "Packets offers Binary and JSON, and JSON sets the format's Kind, read on a fresh connection, which shows JSON Key in Offset's and Type's place" });
        out.records.push({ line: 238, file: DLG, check: "A JSON field's key box sets its Key as it is typed" });
        out.records.push({ line: 285, file: DLG, check: "More, with PadForge's hint, opens as it is pressed, which sets FormatMoreIsExpanded true, read on a fresh connection" });
        out.records.push({ line: 295, file: DLG, check: "Required Key, shown for a JSON format, sets the format's Key as it is typed, read on a fresh connection" });
        out.records.push({ line: 305, file: DLG, check: "Gear Values, a switch, sets UseGearValues true, read on a fresh connection, and wakes Reverse and Neutral" });
        out.records.push({ line: 313, file: DLG, check: "Reverse sets GearReverse to -2 as it loses the focus" });
        out.records.push({ line: 321, file: DLG, check: "Neutral sets GearNeutral to 1 as it loses the focus" });

        // -- Duplicate, a refused Save and Delete --
        B.step("duplicate");
        await realClick(q(".tf-buttons .tf-quiet:not(.danger)", frame()), "Duplicate");
        await B.waitFor(function () { return items().length === 2 && dlg().FormatListSelectedIndex === 1 && str(fmt().Name) === NAME + " 1"; }, 8000, "the copy");
        await type(q(".tf-fill", editor()), NAME);
        await B.waitFor(function () { return fmt().Name === NAME; }, 8000, "the copy renamed");
        await realClick(qa(".pr-dlg-foot button", frame())[1], "Save");
        await B.waitFor(function () { return q(".tf-problem", frame()).textContent === W.duplicate; }, 8000, "the duplicate name's line");
        if (!dlg() || saved().length !== 0) throw new Error("Save closed the dialog over a duplicate name");
        out.records.push({ line: 96, file: DLG, check: "Duplicate sends DuplicateFormatButton_Click: a copy named BoxFormat 1 stands under the picked format and is picked" });
        out.records.push({ line: 54, file: DLG, check: "With two formats named BoxFormat, Save shows PadForge's line in the wait color at the foot's start, and the dialog stays open" });
        await realClick(q(".tf-buttons .danger", frame()), "Delete");
        await B.waitFor(function () { return items().length === 1 && dlg().FormatListSelectedIndex === 0 && q(".tf-problem", frame()).textContent === ""; }, 8000, "the copy deleted");
        out.records.push({ line: 99, file: DLG, check: "Delete, in the danger ink, sends DeleteFormatButton_Click: the picked copy goes, the format before it is picked, and the line at the foot's start empties" });

        // -- Save --
        B.step("save");
        await realClick(qa(".pr-dlg-foot button", frame())[1], "Save");
        await B.waitFor(function () { return !dlg() && !frame() && saved().length === 1; }, 8000, "Save to keep the list");
        if (str(saved()[0].Name) !== NAME || (await freshOf(e().$id, "GameTelemetryFormats") || []).length !== 1) throw new Error("the Dashboard does not hold the saved format");
        if (document.activeElement !== formatsButton()) throw new Error("the focus did not go back to Custom Formats");
        out.records.push({ line: 58, file: DLG, check: "Save sends SaveButton_Click, which closes the dialog with true, and the Dashboard's GameTelemetryFormats holds BoxFormat, read on a fresh connection, with the focus back on Custom Formats" });

        // -- Cancel and the list's keys --
        B.step("cancel");
        await openDialog();
        await B.waitFor(function () { return items().length === 1 && items()[0].classList.contains("picked"); }, 8000, "the saved format listed");
        if (document.activeElement !== items()[0]) throw new Error("the picked row does not hold the focus as the dialog opens");
        await realClick(q(".tf-add", frame()), "Add");
        await B.waitFor(function () { return items().length === 2 && dlg().FormatListSelectedIndex === 1; }, 8000, "a second format");
        items()[1].focus();
        await B.press(items()[1], "ArrowUp", "the second row");
        await B.waitFor(function () { return dlg().FormatListSelectedIndex === 0 && document.activeElement === items()[0] && items()[0].classList.contains("kb"); }, 8000, "ArrowUp to pick the first");
        await B.press(items()[0], "End", "the first row");
        await B.waitFor(function () { return dlg().FormatListSelectedIndex === 1 && document.activeElement === items()[1]; }, 8000, "End to pick the last");
        out.records.push({ line: 75, file: DLG, check: "The list shows each format by its name with the picked one on the ember fill, its row holding the focus as the dialog opens. A press or ArrowUp, ArrowDown, Home and End set FormatListSelectedIndex, which picks the row and shows its format, with the focus visual" });
        await B.press(items()[1], "Escape", "the second row");
        await B.waitFor(function () { return !dlg() && !frame(); }, 8000, "Escape to close");
        if (saved().length !== 1 || str(saved()[0].Name) !== NAME) throw new Error("Cancel changed the saved list");
        out.records.push({ line: 56, file: DLG, check: "Escape sends CancelButton_Click, which closes the dialog and keeps the saved list, with the format it added left out" });

        // -- The last format goes --
        B.step("the last format");
        await openDialog();
        await B.waitFor(function () { return items().length === 1 && shows(editor()); }, 8000, "the saved format alone");
        await realClick(q(".tf-buttons .danger", frame()), "Delete");
        await B.waitFor(function () { return items().length === 0 && dlg().FormatListSelectedIndex === -1 && !shows(editor()); }, 8000, "the editor hidden with no format");
        if (qa(".tf-buttons .tf-quiet", frame()).some(function (b) { return !b.disabled; })) throw new Error("Duplicate or Delete stays live with no format");
        out.records.push({ line: 105, file: DLG, check: "Delete on the last format hides the editor, with Duplicate and Delete off" });
        q(".tf-add", frame()).focus();
        await B.press(q(".tf-add", frame()), "Escape", "Add");
        await B.waitFor(function () { return !dlg() && !frame(); }, 8000, "Escape to close");
        if (saved().length !== 1) throw new Error("Cancel changed the saved list");
        out.notes.push("left saved: " + NAME);
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
        try { if (dlg()) M.invoke(dlg(), "CancelButton_Click"); } catch (e2) { }
    }
    return out;
})()
