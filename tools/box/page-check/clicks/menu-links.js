// Checks on a box that a menu opens from a cell of another menu and from a
// macro step (Views/PadPage.xaml 17042-17049 and 15460-15475): the Menu
// picker of an Open Menu cell and of an Open Menu step. The run makes slot 1
// as Add a Controller's Xbox tile does when the box lists no slot
// (MainWindow.xaml.cs 6264-6281 at bb59658c8), gives it three menus and a
// macro, and takes them away at the end, whatever happened before, and the
// slot if it made it. Each pick is read back on a fresh connection.
//
// The cell's list has the slot's other menus and never its own, the step's
// has None and every menu. Both must follow a menu that comes, takes another
// name or goes. A picked menu that goes stays picked, by its number and marked
// as gone (MenuEditorItem.cs 56-87). The notes name no slot, menu or device:
// they give counts and numbers only.
//
// window.__boxClick holds the run's settings: slot (the route's slot number,
// 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var slot = args.slot || 1;
    var NAME = "page-check menu links";
    var pad = null, made = false, menus = [], macro = null, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function q(sel) { return document.querySelector(sel); }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function menuIds() { return list(now().Menus).map(idOf); }
    function macroIds() { return list(now().Macros).map(idOf); }

    async function readsBack(id, prop, want, when) {
        var f = await B.fresh(), got = f.get(id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + text(got) + " " + when + ", not " + text(want));
    }

    // One of the two pickers: its select on the page, the object and the
    // members it shows, and what its list holds before the slot's menus.
    function pickerOf(what, find, obj, prop, member, first) {
        function items() { return list(M.byId(obj)[member]); }
        function node() { var n = find(); return n && n.boxCombo && shown(n.boxCombo.box) && n; }
        return {
            what: what,
            items: items,
            // The page lists the box's items by their words, the menus of
            // ids among them in the slot's order.
            lists: async function (ids, when) {
                await B.waitFor(function () {
                    var n = node(), c = items();
                    return n && c.length === first.length + ids.length && n.options.length === c.length
                        && c.every(function (o, i) { return n.options[i].textContent === o.Label; })
                        && first.every(function (v, i) { return c[i].Value === v; })
                        && ids.every(function (id, i) { return c[first.length + i].Label === M.byId(id).Name; });
                }, 8000, what + " to list " + (first.length + ids.length) + " items " + when);
            },
            holds: async function (value, when) {
                await B.waitFor(function () {
                    var n = node(), at = items().filter(function (o) { return o.Value === value; })[0];
                    return n && at && M.byId(obj)[prop] === value && B.comboShows(n) === at.Label;
                }, 8000, what + " to hold and show " + value + " " + when);
                await readsBack(obj, prop, value, when);
            },
            // The item of the menu id, picked as a person picks it.
            pick: async function (id) {
                var item = items().filter(function (o) { return o.Label === M.byId(id).Name; })[0];
                if (!item) throw new Error(what + " lists no item of the menu");
                await B.comboPick(node(), function (o) { return o.textContent === item.Label; }, what);
                return item.Value;
            }
        };
    }

    async function newMenu() {
        var before = menuIds();
        B.click(await B.waitFor(function () { var b = q(".macros-list-rule .macros-list-add"); return shown(b) && b; }, 8000, "New Menu"), "New Menu");
        var id = await B.waitFor(function () {
            var s = idOf(now().SelectedMenu);
            return s !== undefined && before.indexOf(s) < 0 && menuIds().indexOf(s) >= 0 && s;
        }, 8000, "the new menu");
        menus.push(id);
        return id;
    }

    async function removeMenu(id) {
        M.set(now(), "SelectedMenu", M.byId(id));
        await B.waitFor(function () { return idOf(now().SelectedMenu) === id; }, 8000, "the menu to be picked");
        M.invoke(now(), "RemoveMenuCommand");
        await B.waitFor(function () { return menuIds().indexOf(id) < 0; }, 8000, "the menu to go");
        menus = menus.filter(function (m) { return m !== id; });
    }

    // The menu id in the editor, with its third cell open.
    async function openCell(id) {
        M.set(now(), "SelectedMenu", M.byId(id));
        await B.waitFor(function () { return idOf(now().SelectedMenu) === id; }, 8000, "the menu to be picked");
        M.set(now(), "SelectedConfigTab", 15);
        var cell = idOf(list(M.byId(id).Cells)[2]);
        M.set(M.byId(id), "SelectedCell", M.byId(cell));
        await B.waitFor(function () { return idOf(M.byId(id).SelectedCell) === cell && shown(cellPicker("Action") && cellPicker("Action").boxCombo.box); }, 8000, "the cell's Action");
        return cell;
    }
    function cellPicker(label) { return q('.menus-cells .macro-actions-step.picked .menus-cell-fields select[aria-label="' + label + '"]'); }
    function stepPart(line) { return q('.macro-actions-step.picked [data-pf="' + line + '"]'); }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        pad = padOf(root);
        if (!pad) {
            if (slot !== 1 || list(root.Pads).length) throw new Error("slot " + slot + " is not listed");
            B.step("slot 1");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            made = true;
            pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
        }
        location.hash = "#/pad/" + slot;
        var there = menuIds();
        out.notes.push((made ? "the run made the slot" : "the slot was there") + ", with " + there.length + " menus");

        // Macros & Menus, the sixth section (pages/pad.js SECTIONS).
        B.step("the section");
        B.click(await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[5];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip"), "the Macros & Menus section");
        B.click(await B.waitFor(function () { var p = q(".macros-list-switch"); return shown(p) && p; }, 5000, "the macros' part switch"), "the macros' part switch");
        await B.waitFor(function () { return now().SelectedConfigTab === 1; }, 8000, "SelectedConfigTab 1");

        // The cell. Its kind takes the slot's first other menu, and its
        // picker follows a menu that comes.
        B.step("the cell");
        var one = await newMenu(), two = await newMenu(), cell = await openCell(one);
        var kinds = list(M.byId(cell).BindingKindOptions).filter(function (o) { return o.Value === 5; });
        if (kinds.length !== 1) throw new Error("the cell's kinds hold Open Menu " + kinds.length + " times");
        if (shown(cellPicker("Menu") && cellPicker("Menu").boxCombo.box)) throw new Error("the cell's Menu picker shows before Open Menu is picked");
        await B.comboPick(cellPicker("Action"), function (o) { return o.textContent === kinds[0].Label; }, "the cell's Action");
        var inCell = pickerOf("the cell's Menu picker (17042)", function () { return cellPicker("Menu"); }, cell, "SelectedMenuId", "MenuOptions", []);
        await inCell.lists(there.concat([two]), "once Open Menu is picked");
        await inCell.holds(inCell.items()[0].Value, "once Open Menu is picked");
        var three = await newMenu();
        await openCell(one);
        await inCell.lists(there.concat([two, three]), "after a third menu came");
        var number = await inCell.pick(three);
        await inCell.holds(number, "after the pick");
        await readsBack(cell, "BindingKind", 5, "after the pick");
        out.records.push({ line: 17042, check: "an Open Menu cell's picker lists the slot's other menus, " + inCell.items().length + " with the one that came later, and a pick writes the menu's number, read on a fresh connection" });

        // The step, in a macro of its own.
        B.step("the step");
        var known = macroIds();
        B.click(q(".macros-list-add"), "New Macro");
        macro = await B.waitFor(function () { var s = idOf(now().SelectedMacro); return s !== undefined && known.indexOf(s) < 0 && s; }, 8000, "the new macro");
        M.set(M.byId(macro), "Name", NAME);
        B.click(await B.waitFor(function () { var b = q(".macro-actions-add"); return shown(b) && b; }, 8000, "Add Action"), "Add Action");
        var step = await B.waitFor(function () { var a = list(M.byId(macro).Actions)[0]; return a && idOf(M.byId(macro).SelectedAction) === a.$id && a.$id; }, 8000, "the new step");
        var type = list(M.root().MacroTypeCatalog.Choices).filter(function (c) { return c && c.Type === "OpenMenu"; })[0];
        if (!type) throw new Error("the catalog has no OpenMenu");
        await B.comboPick(await B.waitFor(function () { var n = stepPart(16036); return n && n.boxCombo && shown(n.boxCombo.box) && n; }, 8000, "the step's Type"),
            function (o) { return o.textContent === type.Label; }, "the step's Type (16036)");
        var inStep = pickerOf("the step's Menu picker (15467)", function () { return stepPart(15467); }, step, "OpenMenuId", "OpenMenuChoices", [0]);
        await inStep.lists(there.concat([one, two, three]), "in a new step");
        await inStep.holds(0, "in a new step");
        if (M.byId(step).DisplayText !== type.Label) throw new Error("a step that names no menu reads " + text(M.byId(step).DisplayText));
        await inStep.holds(await inStep.pick(three), "after the pick");
        await B.waitFor(function () { return M.byId(step).DisplayText.indexOf(M.byId(three).Name) > 0; }, 4000, "the step's words to name the menu");
        out.records.push({ line: 15467, check: "an Open Menu step's picker lists None and the slot's " + menuIds().length + " menus, and a pick writes the menu's number, read on a fresh connection, and the step's words name it" });

        // Another name for the second menu reaches both lists.
        B.step("another name");
        M.set(M.byId(two), "Name", NAME);
        await B.waitFor(function () { return M.byId(two).Name === NAME; }, 8000, "the menu's new name");
        await inStep.lists(there.concat([one, two, three]), "after a menu took another name");

        // The third menu goes. Both keep its number, marked as gone.
        B.step("a menu that goes");
        await removeMenu(three);
        M.set(now(), "SelectedConfigTab", 1);
        await B.waitFor(function () { return inStep.items().length === there.length + 4; }, 8000, "the step's list with the menu that is gone");
        await inStep.holds(number, "after the menu went");
        var gone = inStep.items().slice(-1)[0];
        if (gone.Value !== number || gone.Label.indexOf(String(number)) < 0 || menuIds().some(function (id) { return M.byId(id).Name === gone.Label; }))
            throw new Error("the step's list ends with " + text(gone.Label) + " for the menu that is gone");
        await openCell(one);
        await inCell.holds(number, "after the menu went");
        if (inCell.items().slice(-1)[0].Label !== gone.Label) throw new Error("the cell's list marks the menu that is gone by other words than the step's");
        out.notes.push("a picked menu that went stays picked by its number in the cell and in the step, marked by the same words");

        // The two resets: no menu, and no action.
        B.step("the resets");
        var act = cellPicker("Action");
        B.click(act.closest(".row-option-line").querySelector(":scope > .row-option-reset .quiet-reset"), "Action's reset (17050)");
        await B.waitFor(function () { var c = M.byId(cell); return c.BindingKind === 0 && c.ShowMenuPicker === false; }, 8000, "BindingKind 0");
        await readsBack(cell, "BindingKind", 0, "after Action's reset");
        await B.waitFor(function () { return !shown(cellPicker("Menu").boxCombo.box); }, 4000, "the cell's Menu picker to hide");
        out.records.push({ line: 17050, check: "Action's reset takes Open Menu from the cell, read on a fresh connection, and its Menu picker hides" });
        M.set(now(), "SelectedConfigTab", 1);
        B.click(await B.waitFor(function () { var r = stepPart(15472); return shown(r) && r; }, 8000, "the step's reset"), "the step's reset (15472)");
        await inStep.holds(0, "after its reset");
        out.records.push({ line: 15472, check: "the step's reset puts OpenMenuId back to 0, read on a fresh connection, and its picker shows None" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (q(".ui-combo-popup")) document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
            if (pad && !made && M.byId(pad.$id)) {
                if (macro !== null && macroIds().indexOf(macro) >= 0) {
                    M.set(now(), "SelectedMacro", M.byId(macro));
                    await B.waitFor(function () { return idOf(now().SelectedMacro) === macro; }, 8000, "the run's macro to be picked");
                    M.invoke(now(), "RemoveMacroCommand");
                    await B.waitFor(function () { return macroIds().indexOf(macro) < 0; }, 8000, "the run's macro to go");
                }
                while (menus.length) await removeMenu(menus[0]);
                out.notes.push("clean-up: the run's macro and menus are gone");
            }
            if (made) {
                await B.waitFor(function () { return padOf(M.root()); }, 30000, "the run's slot");
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot - 1 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                out.notes.push("clean-up: the run's slot is gone");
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
