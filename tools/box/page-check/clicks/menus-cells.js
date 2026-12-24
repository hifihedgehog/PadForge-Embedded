// Checks the menu editor's Cells block (Views/PadPage.xaml 16888-17087)
// and the Record beside each input of its Opens block (16584, 16670,
// 16691, 16716, 16757, 16793, 16819 and 16845) on a box. The run makes
// slot 1 as Add a Controller's Xbox tile does when the box lists no slot
// (MainWindow.xaml.cs 6264-6281 at bb59658c8), adds a menu with New Menu, drives each
// control, and reads each write back on a fresh connection. Where the
// slot has a device online, a Record is pressed twice: the first press
// starts the recording and the second stops it. No input is pressed
// between them, so no capture runs. The recorder hears only the slot's own
// devices that are online (RecorderService.cs 301-340), and with none it
// arms nothing and puts its no-device words on the status line (345-351,
// MenuEditorItem.cs 1211-1222). The box's answer to a press is then seen
// once, on the first press, and the other presses are listed as passed
// over with the command the page sent. At the end the run removes the menu, and
// the slot if it made it, whatever happened before. The notes name no
// slot or device: they give counts and indexes only.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var slot = args.slot || 1;
    var pad = null, made = false, baseline = 0, menu = null, startHash = location.hash;
    var RECORDING = "Recording" + String.fromCharCode(0x2026);
    var NO_DEVICE = "No device connected to record from."; // Strings.resx 290, Status_NoDeviceToRecord
    var answered = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function menuIds(p) { return list(p && p.Menus).map(idOf); }
    function m() { return M.byId(menu); }
    function rowId() { return idOf(m().OpenRow); }
    function cellIds() { return list(m().Cells).map(idOf); }
    function picked() { return idOf(m().SelectedCell); }

    function q(sel) { return document.querySelector(sel); }
    function macrosSwitch() { return q(".macros-list-card > .macros-list-head > .macros-list-switch"); }
    function newMenu() { return q(".macros-list-rule .macros-list-add"); }
    function part() { return document.querySelectorAll(".macros-editor-card > .macros-part")[1]; }
    function opens() { var p = part(); return p && p.querySelector(".menus-opens"); }
    function cells() { var p = part(); return p && p.querySelector(".menus-cells"); }
    function items() { var c = cells(); return c ? Array.prototype.slice.call(c.querySelectorAll(".macro-actions-list > .macro-actions-step")) : []; }
    function fields() { var c = cells(); return c && c.querySelector(".macro-actions-step.picked > .macro-actions-fields"); }

    // A picker by its name for a screen reader (pages/pad-macros.js).
    function picker(root, label) { return root && root.querySelector('select[aria-label="' + label + '"]'); }
    function rowOf(node) { return node.closest(".row-option-line"); }
    function resetOf(node) { return rowOf(node).querySelector(":scope > .row-option-reset .quiet-reset"); }

    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }
    function hostOf(f) {
        var h = f.get(menu, "SelectedHost");
        return h && h.$ref !== undefined ? f.obj(h.$ref) : h;
    }

    // A press on a list's item with the left button, as the browser
    // reports one: mousedown and mouseup on the element at its center,
    // then the click (pages/pad-macro-actions.js, partList).
    async function pressItem(node, what) {
        B.reachable(node, what);
        var r = node.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        var target = document.elementFromPoint(x, y);
        var o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
        target.dispatchEvent(new MouseEvent("mousedown", Object.assign({ buttons: 1 }, o)));
        target.dispatchEvent(new MouseEvent("mouseup", Object.assign({ buttons: 0 }, o)));
        target.dispatchEvent(new MouseEvent("click", Object.assign({ buttons: 0 }, o)));
        await B.sleep(0);
    }

    async function pickedIs(id, line, what) {
        await B.waitFor(function () { return picked() === id; }, 8000, "SelectedCell on the page's model after " + what);
        await boxReads("after " + what, function (f) { var s = idOf(f.get(menu, "SelectedCell")); if (s !== id) return "reads SelectedCell " + text(s); });
        var at = cellIds().indexOf(id);
        out.records.push({ line: line, check: what + ": SelectedCell " + (id === undefined ? "none" : "cell " + (at + 1) + " of " + cellIds().length) + ", read on a fresh connection" });
    }

    async function waitShown(root, label, what) {
        return B.waitFor(function () { var s = picker(root(), label); return s && shown(s.boxCombo && s.boxCombo.box) && s; }, 8000, what);
    }

    // A setting picker of the open cell or of the menu: picks the item
    // whose Value is value by its Label, then reads member on the box.
    async function pickValue(root, label, obj, listName, member, value, line) {
        var before = M.byId(obj)[member];
        var target = list(M.byId(obj)[listName]).filter(function (it) { return it && typeof it === "object" && it.Value === value; })[0];
        if (!target) throw new Error(listName + " holds no Value " + value);
        var s = await waitShown(root, label, label + " to show");
        var words = await B.comboPick(s, function (o) { return o.textContent === target.Label; }, label);
        await B.waitFor(function () { return M.byId(obj)[member] === value; }, 8000, member + " on the page's model");
        await boxReads("after " + label, function (f) { if (f.get(obj, member) !== value) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: label + " picks " + text(words) + ": " + member + " " + text(before) + " to " + text(value) + ", read on a fresh connection" });
        return before;
    }

    // A picker over a list of the open cell's: picks the first item that
    // match takes, by its place in the list (pages/pad-macro-actions.js,
    // picker), and reads the written value back.
    async function pickListed(label, obj, listName, member, value, match, line) {
        var all = list(M.byId(obj)[listName]).map(function (it) { return it && it.$ref !== undefined ? M.byId(it.$ref) : it; })
            .filter(function (it) { return it && typeof it === "object"; });
        var target = all.filter(match)[0];
        if (!target) throw new Error(listName + " holds no item the run can pick");
        var before = M.byId(obj)[member];
        var s = await waitShown(fields, label, label + " to show");
        await B.comboPick(s, function (o) { return all[Number(o.value)] === target; }, label);
        await B.waitFor(function () { return M.byId(obj)[member] === target[value]; }, 8000, member + " on the page's model");
        await boxReads("after " + label, function (f) { if (f.get(obj, member) !== target[value]) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: label + " picks item " + all.indexOf(target) + " of " + all.length + " in " + listName + ": " + member + " " + text(before) + " to " + text(target[value]) + ", read on a fresh connection" });
        return before;
    }

    async function resetTo(button, obj, member, was, line, what) {
        B.click(button, what);
        await B.waitFor(function () { return M.byId(obj)[member] === was; }, 8000, member + " back on the page's model");
        await boxReads("after " + what, function (f) { if (f.get(obj, member) !== was) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: what + " puts " + member + " back to " + text(was) + ", read on a fresh connection" });
    }

    // A Record pressed twice: the box's words for it go from Record to
    // Recording... and back, read on a fresh connection each time, and the
    // button's face from Record to Stop and back.
    async function recordTwice(button, obj, member, line, what) {
        var was = M.byId(obj)[member];
        if (!shown(button)) throw new Error(what + "'s Record does not show");
        B.click(button, what + "'s Record");
        await B.waitFor(function () { return M.byId(obj)[member] === RECORDING; }, 8000, member + " " + RECORDING + " on the page's model");
        await B.waitFor(function () { return button.classList.contains("stop") && button.textContent === "Stop"; }, 3000, what + "'s Record to show Stop");
        await boxReads("after " + what + "'s Record", function (f) { if (f.get(obj, member) !== RECORDING) return "reads " + member + " " + text(f.get(obj, member)); });
        B.click(button, what + "'s Stop");
        await B.waitFor(function () { return M.byId(obj)[member] === was; }, 8000, member + " back on the page's model");
        await B.waitFor(function () { return !button.classList.contains("stop") && button.textContent === "Record"; }, 3000, what + "'s Record to show Record");
        await boxReads("after " + what + "'s Stop", function (f) { if (f.get(obj, member) !== was) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: what + "'s Record starts the recording and a second press stops it: " + member + " " + text(was) + " to " + text(RECORDING) +
            " and back, the face Record to Stop and back, read on a fresh connection. No input was pressed, so no capture ran" });
    }
    function recordOf(select) { return rowOf(select).querySelector(".macro-actions-record"); }

    function deviceOnline() {
        return list(now().MappedDevices).some(function (d) {
            var x = d && d.$ref !== undefined ? M.byId(d.$ref) : d;
            return !!x && x.IsOnline === true;
        });
    }
    function status() { var r = M.root(); return r && r.Main ? r.Main.StatusText : undefined; }

    // A Record on a slot with no device online: one press. The page sends
    // command with arg, the button stays Record and member stays as it
    // was, read on a fresh connection. The first such press whose status
    // line changes to the no-device words is the box's answer and is
    // recorded. Any other is listed as passed over.
    async function recordUnit(button, obj, member, command, arg, line, what) {
        if (deviceOnline()) return recordTwice(button, obj, member, line, what);
        var was = M.byId(obj)[member], before = status();
        if (!answered && !out.notes.some(function (n) { return n.indexOf("the status line") === 0; }))
            out.notes.push("the status line " + (before === NO_DEVICE ? "already read" : "did not read") + " the no-device words before the first Record");
        if (!shown(button)) throw new Error(what + "'s Record does not show");
        var heard = B.asks([command]);
        B.click(button, what + "'s Record");
        var seen = false;
        if (!answered && before !== NO_DEVICE) {
            seen = !!await B.waitFor(function () { return status() === NO_DEVICE; }, 8000, "the box's no-device words on the status line");
        } else {
            await B.sleep(800);
        }
        var got = heard.stop();
        var argWas = got.length ? got[0].arg : null;
        var argOk = arg === undefined ? argWas === undefined : (typeof arg === "string" ? argWas === arg : idOf(argWas) === arg);
        if (got.length !== 1 || got[0].id !== pad.$id || !argOk) throw new Error(what + "'s Record sent " + got.length + " " + command + " calls, not one on the pad with its argument");
        if (M.byId(obj)[member] !== was || button.classList.contains("stop") || button.textContent !== "Record") throw new Error(what + "'s Record armed with no device online");
        await boxReads("after " + what + "'s Record", function (f) { if (f.get(obj, member) !== was) return "reads " + member + " " + text(f.get(obj, member)); });
        var sent = command + (arg === undefined ? " with no argument" : typeof arg === "string" ? " with " + text(arg) : " with the opener's row");
        if (seen) {
            answered = true;
            out.records.push({ line: line, check: what + "'s Record sends " + sent + ". The slot has no device online, so the box arms nothing and its status line reads " +
                text(NO_DEVICE) + ". " + member + " stays " + text(was) + " and the face stays Record, read on a fresh connection" });
        } else {
            out.skipped.push({ line: line, why: what + "'s Record sent " + sent + ", but with no device online the box's answer repeats the status line an earlier press set, so it cannot be told apart" });
        }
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
        location.hash = "#/pad/" + slot;
        baseline = list(now().Menus).length;
        out.notes.push((made ? "the run made the slot" : "the slot was there") + ", with " + baseline + " menus");

        B.step("a menu");
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[5];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Macros & Menus section");
        B.click(await B.waitFor(function () { var p = macrosSwitch(); return shown(p) && p; }, 5000, "the macros' part switch"), "the macros' part switch");
        await B.waitFor(function () { return now().SelectedConfigTab === 1; }, 8000, "SelectedConfigTab 1");
        var before = menuIds(now());
        B.click(await B.waitFor(function () { var b = newMenu(); return shown(b) && b; }, 5000, "New Menu"), "New Menu");
        menu = await B.waitFor(function () {
            var s = now().SelectedMenu;
            return s && before.indexOf(idOf(s)) < 0 && menuIds(now()).indexOf(idOf(s)) >= 0 && idOf(s);
        }, 8000, "the new menu");
        await B.waitFor(function () { return shown(cells()) && items().length === cellIds().length && items().length > 2; }, 8000, "the Cells block");
        out.notes.push("the new menu has " + cellIds().length + " cells and the list shows " + items().length);

        // CellsList (16898-16901): a press on a cell's head opens it, and
        // End and Home move the pick to the last and the first cell.
        B.step("the list");
        var ids = cellIds();
        await pressItem(items()[1].querySelector(".menus-cell-name"), "cell 2's head");
        await pickedIs(ids[1], 16898, "a press on cell 2's head");
        var openedOn = await B.waitFor(function () { return fields(); }, 5000, "cell 2's fields");
        if (!items()[1].contains(openedOn)) throw new Error("the fields opened under another cell");
        if (!await B.press(items()[1], "End", "cell 2")) throw new Error("End was left to the browser");
        await pickedIs(ids[ids.length - 1], 16898, "End on cell 2");
        if (!await B.press(items()[ids.length - 1], "Home", "the last cell")) throw new Error("Home was left to the browser");
        await pickedIs(ids[0], 16898, "Home on the last cell");

        // Edit Cell (17034-17042): on the open cell it closes it, and on
        // another it opens that one (MenuEditorItem.cs 1476-1477).
        B.step("Edit Cell");
        B.click(items()[0].querySelector(".menus-cell-edit"), "cell 1's Edit Cell");
        await pickedIs(undefined, 17034, "Edit Cell on the open cell 1");
        B.click(items()[2].querySelector(".menus-cell-edit"), "cell 3's Edit Cell");
        await pickedIs(ids[2], 17034, "Edit Cell on cell 3");
        var cell = ids[2];

        // Name (16911-16913).
        B.step("Name");
        var nameBox = await B.waitFor(function () { var f = fields(); return f && f.querySelector('input.text-box[aria-label="Name"]'); }, 5000, "the Name box");
        var labelWas = M.byId(cell).Label;
        await B.typeThenLeave(nameBox, "Run", "the Name box");
        await B.waitFor(function () { return M.byId(cell).Label === "Run"; }, 8000, "Label on the page's model");
        await boxReads("after the Name box", function (f) { if (f.get(cell, "Label") !== "Run") return "reads Label " + text(f.get(cell, "Label")); });
        await B.waitFor(function () { return items()[2].querySelector(".menus-cell-name").textContent === M.byId(cell).RowName; }, 3000, "the head to show RowName");
        out.records.push({ line: 16911, check: "the Name box Label " + text(labelWas) + " to \"Run\", read on a fresh connection, and the head shows the box's RowName" });
        await resetTo(resetOf(nameBox), cell, "Label", labelWas, 16913, "Name's reset");

        // Action (16920-16951): the kind, the key's and the button's
        // pickers, the macro's where the slot has a macro, and the reset.
        B.step("Action");
        var kindWas = await pickValue(fields, "Action", cell, "BindingKindOptions", "BindingKind", 1, 16920);
        await B.waitFor(function () { return M.byId(cell).ShowKeyPicker === true; }, 8000, "ShowKeyPicker");
        var vkWas = M.byId(cell).SelectedKeyVk;
        await pickListed("Keyboard Key", cell, "KeyOptions", "SelectedKeyVk", "Vk", function (it) { return typeof it.Vk === "number" && it.Vk !== vkWas; }, 16927);
        await pickValue(fields, "Action", cell, "BindingKindOptions", "BindingKind", 2, 16920);
        await B.waitFor(function () { return M.byId(cell).ShowButtonPicker === true; }, 8000, "ShowButtonPicker");
        var flagWas = M.byId(cell).SelectedButtonFlag;
        await pickListed("Controller Button", cell, "ButtonOptions", "SelectedButtonFlag", "Value", function (it) { return it.Value !== flagWas; }, 16934);
        out.skipped.push({ line: 16943, why: "the run makes no macro, so the box offers " + list(M.byId(cell).BindingKindOptions).length +
            " kinds and " + list(M.byId(cell).MacroOptions).length + " macros" });
        await resetTo(resetOf(picker(fields(), "Action")), cell, "BindingKind", kindWas, 16951, "Action's reset");

        // Reset Cell (17028-17033): shown on the open cell, it puts the
        // cell's settings back.
        B.step("Reset Cell");
        nameBox = fields().querySelector('input.text-box[aria-label="Name"]');
        await B.typeThenLeave(nameBox, "Run", "the Name box");
        await B.waitFor(function () { return M.byId(cell).Label === "Run"; }, 8000, "Label on the page's model");
        var resetCell = items()[2].querySelector(".menus-cell-reset");
        if (!shown(resetCell) || shown(items()[0].querySelector(".menus-cell-reset"))) throw new Error("Reset Cell shows on another cell than the open one");
        B.click(resetCell, "Reset Cell");
        await B.waitFor(function () { return M.byId(cell) && M.byId(cell).Label === labelWas; }, 8000, "Label back on the page's model");
        await boxReads("after Reset Cell", function (f) { if (f.get(cell, "Label") !== labelWas) return "reads Label " + text(f.get(cell, "Label")); });
        out.records.push({ line: 17028, check: "Reset Cell on the open cell puts Label \"Run\" back to " + text(labelWas) + ", read on a fresh connection" });
        var icon = fields().querySelector(".menus-cell-none");
        out.notes.push("the open cell's Icon row shows " + (shown(icon) ? "No Icon" : "an icon") + " while HasIcon is " + text(M.byId(cell).HasIcon));
        out.skipped.push({ line: 16983, why: "the cell carries no icon here. clicks/menus-icon.js gives one through the icon picker and records the reset" });

        // Add Cell (17072) and the count's reset (17083). The box makes the
        // cells anew and opens the new last one (MenuEditorItem.cs
        // 1483-1487 and 1501-1543).
        B.step("Add Cell");
        var countWas = m().CellCount;
        B.click(cells().querySelector(".menus-cells-foot .macro-actions-add"), "Add Cell");
        await B.waitFor(function () { return m().CellCount === countWas + 1 && items().length === countWas + 1 && picked() === cellIds()[countWas]; }, 8000, "a new open last cell");
        await boxReads("after Add Cell", function (f) { if (f.get(menu, "CellCount") !== countWas + 1) return "reads CellCount " + text(f.get(menu, "CellCount")); });
        if (!items()[countWas].contains(fields())) throw new Error("the new last cell is not the open one");
        out.records.push({ line: 17072, check: "Add Cell CellCount " + countWas + " to " + (countWas + 1) + ", the list shows " + items().length + " cells with the last one open, read on a fresh connection" });
        B.click(cells().querySelector(".menus-cells-count"), "the count's reset");
        await B.waitFor(function () { return m().CellCount === countWas && items().length === countWas; }, 8000, "CellCount back on the page's model");
        await boxReads("after the count's reset", function (f) { if (f.get(menu, "CellCount") !== countWas) return "reads CellCount " + text(f.get(menu, "CellCount")); });
        out.records.push({ line: 17083, check: "the count's reset puts CellCount back to " + countWas + " and the list shows " + items().length + " cells, read on a fresh connection" });

        // The Records of Opens: Opens With and Steer With on the Radial
        // Ring, Steer X and Y on Custom Axes, then the Hotbar's four.
        B.step("Opens With's Record");
        out.notes.push(deviceOnline() ? "the slot has a device online" : "the slot has no device online");
        await recordUnit(recordOf(await waitShown(opens, "Opens With", "Opens With to show")), rowId(), "RecordText", "MenuKeyboardRecordCommand", rowId(), 16584, "Opens With");
        B.step("Steer With's Record");
        var hostLabel = m().HostInputLabel;
        await recordUnit(recordOf(await waitShown(opens, hostLabel, hostLabel + " to show")), menu, "HostRecordText", "MenuHostRecordCommand", undefined, 16670, hostLabel);
        var hosts = list(m().HostOptions).filter(function (it) { return it && typeof it === "object"; });
        var custom = hosts.filter(function (it) { return it.Descriptor === "Custom"; })[0];
        var hostWas = m().SelectedHost && m().SelectedHost.Descriptor;
        if (custom) {
            B.step("Steer X and Y's Records");
            await B.comboPick(await waitShown(opens, hostLabel, hostLabel + " to show"), function (o) { return hosts[Number(o.value)] === custom; }, hostLabel);
            await B.waitFor(function () { return m().ShowsCustomAxesRows === true; }, 8000, "ShowsCustomAxesRows");
            await recordUnit(recordOf(await waitShown(opens, "Steer X", "Steer X to show")), menu, "CustomXRecordText", "MenuRecordTargetCommand", "CustomX", 16691, "Steer X");
            await recordUnit(recordOf(await waitShown(opens, "Steer Y", "Steer Y to show")), menu, "CustomYRecordText", "MenuRecordTargetCommand", "CustomY", 16716, "Steer Y");
            B.click(resetOf(picker(opens(), hostLabel)), hostLabel + "'s reset");
            await B.waitFor(function () { return m().SelectedHost && m().SelectedHost.Descriptor === hostWas; }, 8000, "the first host back on the page's model");
            await boxReads("after " + hostLabel + "'s reset", function (f) { var h = hostOf(f); if (!h || h.Descriptor !== hostWas) return "reads another host"; });
        } else {
            out.skipped.push({ line: 16691, why: "the box offers no Custom Axes host" });
            out.skipped.push({ line: 16716, why: "the box offers no Custom Axes host" });
        }
        B.step("the Hotbar's Records");
        var styleWas = m().KindIndex;
        var style = await waitShown(opens, "Style", "Style to show");
        var hotbar = list(m().KindOptions).filter(function (it) { return it && it.Value === 3; })[0];
        await B.comboPick(style, function (o) { return o.textContent === hotbar.Label; }, "Style");
        await B.waitFor(function () { return m().IsHotbar === true; }, 8000, "IsHotbar");
        await recordUnit(recordOf(await waitShown(opens, "Show or Hide", "Show or Hide to show")), rowId(), "RecordText", "MenuKeyboardRecordCommand", rowId(), 16757, "Show or Hide");
        var hb = [["Previous", "HotbarPrevious", 16793], ["Next", "HotbarNext", 16819], ["Fire", "HotbarFire", 16845]];
        for (var i = 0; i < hb.length; i++)
            await recordUnit(recordOf(await waitShown(opens, hb[i][0], hb[i][0] + " to show")), menu, hb[i][1] + "RecordText", "MenuRecordTargetCommand", hb[i][1], hb[i][2], hb[i][0]);
        B.click(resetOf(picker(opens(), "Style")), "Style's reset");
        await B.waitFor(function () { return m().KindIndex === styleWas; }, 8000, "KindIndex back on the page's model");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (document.querySelector(".ui-combo-popup")) document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
            if (pad && !made && menu !== null && M.byId(pad.$id) && menuIds(now()).indexOf(menu) >= 0) {
                M.set(now(), "SelectedMenu", M.byId(menu));
                await B.waitFor(function () { return idOf(now().SelectedMenu) === menu; }, 5000, "the test menu to be picked");
                M.invoke(now(), "RemoveMenuCommand");
                await B.waitFor(function () { return menuIds(now()).indexOf(menu) < 0; }, 8000, "the test menu's removal");
                var after = await B.fresh();
                if (menuIds(after.obj(pad.$id)).length !== baseline) throw new Error("a fresh connection reads " + menuIds(after.obj(pad.$id)).length + " menus, not " + baseline);
                out.notes.push("clean-up: the test menu was removed, and a fresh connection reads " + baseline + " menus");
            }
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot - 1 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f3 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + list((f3.obj(M.root().$id) || {}).Pads).length + " pads");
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
