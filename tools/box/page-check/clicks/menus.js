// Checks the Menus part of Macros & Menus (Views/PadPage.xaml
// 13549-13591 and the head of MenuEditorHost, 16456-16507) on a box. The
// run makes slot 1 as Add a Controller's Xbox tile does when the box lists
// no slot (MainWindow.xaml.cs 6264-6281 at bb59658c8), and deletes it at the end,
// whatever happened before. On a slot that was there, the menus it added
// are removed instead. Each write the page sends is read back on a fresh
// connection. The notes name no slot or device: they give counts and
// indexes only.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var slot = args.slot || 1;
    var NAME = "page-check menus";
    var pad = null, made = false, baseline = 0, added = [], startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function menuIds(p) { return list(p && p.Menus).map(idOf); }

    // The parts of the page this run drives: the list card's two heads
    // (13489-13522 and 13549-13567), the menus' list (13568-13591), and
    // the editor card's second part, MenuEditorHost (16436-16507).
    function q(sel) { return document.querySelector(sel); }
    function macrosSwitch() { return q(".macros-list-card > .macros-list-head > .macros-list-switch"); }
    function menusSwitch() { return q(".macros-list-rule .macros-list-switch"); }
    function newMenu() { return q(".macros-list-rule .macros-list-add"); }
    function menusList() { return q('.macros-list[aria-label="Menus"]'); }   // Pad_Menus, Strings.resx
    function parts() { return document.querySelectorAll(".macros-editor-card > .macros-part"); }
    function menusPart() { return parts()[1]; }
    function inMenus(sel) { var p = menusPart(); return p && p.querySelector(sel); }

    // The box's values on a fresh connection.
    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }

    // The part that shows on the page: the menus' while MacrosPartIndex is
    // 1, with its switch checked and the macros' switch not.
    async function partShows(menus, what) {
        await B.waitFor(function () {
            var ps = parts();
            return ps.length === 2 && shown(ps[1]) === menus && shown(ps[0]) === !menus
                && menusSwitch().getAttribute("aria-checked") === (menus ? "true" : "false")
                && macrosSwitch().getAttribute("aria-checked") === (menus ? "false" : "true");
        }, 8000, "the " + (menus ? "menus'" : "macros'") + " part to show " + what);
    }

    // The editor shows the box's picked menu: its name in the name box and
    // Enabled in the switch.
    async function editorShows(id, what) {
        await B.waitFor(function () {
            var m = M.byId(id), name = inMenus(".macros-head .macros-name"), sw = inMenus(".macros-head .switch-check-box input");
            return m && name && sw && name.value === String(m.Name == null ? "" : m.Name) && sw.checked === (m.Enabled === true);
        }, 8000, "the menu editor to show the picked menu " + what);
    }

    // More in the menu editor's head (16464-16484), then the item with
    // words.
    async function moreItem(words) {
        B.click(inMenus(".macros-head .macros-head-more"), "the menu editor's More");
        // The menu slides open in 0.167 s inside a clip (pad-kit.css,
        // .kit-menu.opening), so the item is clicked once the point at its
        // center is the item's.
        var item = await B.waitFor(function () {
            var n = Array.prototype.filter.call(document.querySelectorAll(".kit-menu-popup .kit-menu-item"), function (n) {
                return n.textContent === words;
            })[0];
            if (!n) return null;
            try { B.reachable(n, "More's " + words, { noScroll: true }); } catch (e) { return null; }
            return n;
        }, 3000, "More's " + words + " to show whole");
        if (item.getAttribute("aria-disabled") === "true") throw new Error("More's " + words + " is disabled");
        B.click(item, "More's " + words);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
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

        // Macros & Menus, the sixth section (pages/pad.js SECTIONS). The
        // page's section strip leaves the box's SelectedConfigTab alone, so
        // the macros' switch is clicked first: GoToTab(1) puts the box in
        // the section, which AddMenuCommand's ShowMacrosPart asks for
        // (PadViewModel.Sections.cs 226-229).
        B.step("the section");
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[5];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Macros & Menus section");
        B.click(await B.waitFor(function () { var p = macrosSwitch(); return shown(p) && p; }, 5000, "the macros' part switch"), "the macros' part switch");
        await B.waitFor(function () { return now().SelectedConfigTab === 1; }, 8000, "SelectedConfigTab 1");
        await partShows(false, "after the macros' switch");

        // New Menu (13551-13560): AddMenuCommand adds a menu, picks it and
        // shows the menus' part (PadViewModel.cs 6491-6514 at bb59658c8).
        B.step("New Menu");
        var before = menuIds(now());
        B.click(await B.waitFor(function () { var b = newMenu(); return shown(b) && b; }, 5000, "New Menu"), "New Menu");
        var first = await B.waitFor(function () {
            var p = now(), s = p.SelectedMenu, ids = menuIds(p);
            return ids.length === baseline + 1 && s && before.indexOf(idOf(s)) < 0 && ids.indexOf(idOf(s)) >= 0 && idOf(s);
        }, 8000, "the new menu");
        added.push(first);
        await partShows(true, "after New Menu");
        await editorShows(first, "after New Menu");
        await boxReads("after New Menu", function (f) {
            var p = f.obj(pad.$id);
            if (menuIds(p).length !== baseline + 1) return "lists " + menuIds(p).length + " menus";
            if (idOf(p.SelectedMenu) !== first) return "has another menu picked";
            if (p.MacrosPartIndex !== 1 || p.SelectedConfigTab !== 15) return "reads MacrosPartIndex " + text(p.MacrosPartIndex) + " and SelectedConfigTab " + text(p.SelectedConfigTab);
            if (p.HasSelectedMenu !== true) return "reads HasSelectedMenu " + text(p.HasSelectedMenu);
        });
        out.records.push({ line: 13551, check: "New Menu invokes AddMenuCommand: the slot's menus " + baseline + " to " + (baseline + 1) + ", the new one picked and MacrosPartIndex 1, read on a fresh connection" });

        // The two switches (13517-13521 and 13561-13565): GoToTab with
        // Tag 1, then Tag 15.
        B.step("the part switches");
        B.click(macrosSwitch(), "the macros' part switch");
        await partShows(false, "after the macros' switch");
        await boxReads("after the macros' switch", function (f) {
            var p = f.obj(pad.$id);
            if (p.MacrosPartIndex !== 0 || p.SelectedConfigTab !== 1) return "reads MacrosPartIndex " + text(p.MacrosPartIndex) + " and SelectedConfigTab " + text(p.SelectedConfigTab);
        });
        B.click(menusSwitch(), "the menus' part switch");
        await partShows(true, "after the menus' switch");
        await editorShows(first, "after the menus' switch");
        await boxReads("after the menus' switch", function (f) {
            var p = f.obj(pad.$id);
            if (p.MacrosPartIndex !== 1 || p.SelectedConfigTab !== 15) return "reads MacrosPartIndex " + text(p.MacrosPartIndex) + " and SelectedConfigTab " + text(p.SelectedConfigTab);
        });
        out.records.push({ line: 13561, check: "the menus' switch sets SelectedConfigTab 1 to 15: MacrosPartIndex 0 to 1, read on a fresh connection, and the menus' part shows" });

        // The name (16495-16497): Name, written as it is typed.
        B.step("the name");
        var oldName = M.byId(first).Name;
        var nameBox = inMenus(".macros-head .macros-name");
        B.reachable(nameBox, "the menu's name");
        nameBox.focus();
        nameBox.select();
        nameBox.value = NAME;
        nameBox.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: NAME }));
        await B.leave(nameBox);
        await B.waitFor(function () { return M.byId(first).Name === NAME; }, 8000, "the name on the page's model");
        await boxReads("after the name was typed", function (f) {
            if (f.get(first, "Name") !== NAME) return "reads the name " + text(f.get(first, "Name"));
        });
        await B.waitFor(function () {
            var r = menusList().querySelector('.macros-list-item[aria-label="' + NAME + '"]');
            return r && r.querySelector(".macros-list-name").textContent === NAME;
        }, 5000, "the list's row to show the name");
        out.records.push({ line: 16495, check: "Name " + text(oldName) + " to " + text(NAME) + ", read on a fresh connection, and the list's row shows it" });

        // The pencil (16498-16505): RenameName_Click focuses the name and
        // selects all of it (PadPage.xaml.cs 2238-2243). It writes nothing.
        var pencil = inMenus(".macros-head .macros-rename");
        B.click(pencil, "the pencil");
        await B.waitFor(function () {
            var n = inMenus(".macros-head .macros-name");
            return document.activeElement === n && n.selectionStart === 0 && n.selectionEnd === n.value.length;
        }, 3000, "the pencil to focus the name with all of it selected");
        out.notes.push("the pencil focuses the name and selects all of it");

        // Enabled (16487-16489) and its reset (16486), ResetSettingCommand
        // with Enabled, which sets it true (SettingResetCommands.cs
        // 1409-1413 at bb59658c8).
        B.step("Enabled");
        var sw = inMenus(".macros-head .switch-check-box input");
        if (!sw.checked) throw new Error("the new menu's switch is off");
        B.click(sw, "the Enabled switch");
        await B.waitFor(function () { return M.byId(first).Enabled === false; }, 8000, "Enabled false on the page's model");
        await boxReads("after the switch", function (f) { if (f.get(first, "Enabled") !== false) return "reads Enabled " + text(f.get(first, "Enabled")); });
        await B.waitFor(function () {
            var r = menusList().querySelector('.macros-list-item[aria-label="' + NAME + '"] .macros-list-dot');
            return r && r.classList.contains("off");
        }, 5000, "the row's dot to go quiet");
        out.records.push({ line: 16487, check: "Enabled true to false, read on a fresh connection, and the switch and the row's dot show it" });
        B.click(inMenus(".macros-head .macros-head-reset"), "Enabled's reset");
        await B.waitFor(function () { return M.byId(first).Enabled === true; }, 8000, "Enabled true on the page's model");
        await boxReads("after the reset", function (f) { if (f.get(first, "Enabled") !== true) return "reads Enabled " + text(f.get(first, "Enabled")); });
        await B.waitFor(function () { return inMenus(".macros-head .switch-check-box input").checked; }, 5000, "the switch to show Enabled");
        out.records.push({ line: 16486, check: "Enabled false back to true through ResetSettingCommand, read on a fresh connection, and the switch shows it" });

        // Duplicate (16474): DuplicateMenuCommand adds a copy and picks it
        // (PadViewModel.cs 6530-6552 at bb59658c8).
        B.step("Duplicate");
        await moreItem("Duplicate");   // Common_Duplicate
        var copy = await B.waitFor(function () {
            var p = now(), s = p.SelectedMenu;
            return menuIds(p).length === baseline + 2 && s && idOf(s) !== first && idOf(s);
        }, 8000, "the copy");
        added.push(copy);
        await editorShows(copy, "after Duplicate");
        await boxReads("after Duplicate", function (f) {
            var p = f.obj(pad.$id);
            if (menuIds(p).length !== baseline + 2) return "lists " + menuIds(p).length + " menus";
            if (idOf(p.SelectedMenu) !== copy) return "has another menu picked";
            if (f.get(copy, "Name") === NAME) return "reads the copy's name as the menu's";
        });
        out.records.push({ line: 16474, check: "Duplicate invokes DuplicateMenuCommand: the slot's menus " + (baseline + 1) + " to " + (baseline + 2) + ", the copy picked, read on a fresh connection" });

        // A pick in the menus' list (13568-13570): ListedMenu, which the
        // box takes as SelectedMenu (PadViewModel.Sections.cs 209-220).
        B.step("the list");
        var row = menusList().querySelector('.macros-list-item[aria-label="' + NAME + '"]');
        B.reachable(row, "the first menu's row");
        row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1 }));
        row.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0 }));
        await B.waitFor(function () { return idOf(now().SelectedMenu) === first; }, 8000, "the first menu picked on the page's model");
        await editorShows(first, "after the list's pick");
        await boxReads("after the list's pick", function (f) {
            var p = f.obj(pad.$id);
            if (idOf(p.SelectedMenu) !== first) return "has another menu picked";
            if (idOf(p.ListedMenu) !== first) return "lists another menu as ListedMenu";
        });
        out.records.push({ line: 13568, check: "a press on a row sets ListedMenu, and the box picks that menu as SelectedMenu, read on a fresh connection, and the editor shows it" });

        // Remove Last Cell (16475-16477): shown while IsCellMenu, it takes
        // CellCount down by one (MenuEditorItem.cs 1493-1494).
        B.step("Remove Last Cell");
        var cells = M.byId(first).CellCount;
        if (M.byId(first).IsCellMenu !== true) throw new Error("the new menu is not a cell menu");
        if (!(cells > 1)) throw new Error("the new menu has " + text(cells) + " cells");
        await moreItem("Remove Last Cell");   // Menu_RemoveLastCell
        await B.waitFor(function () { return M.byId(first).CellCount === cells - 1; }, 8000, "CellCount on the page's model");
        await boxReads("after Remove Last Cell", function (f) { if (f.get(first, "CellCount") !== cells - 1) return "reads CellCount " + text(f.get(first, "CellCount")); });
        out.records.push({ line: 16475, check: "Remove Last Cell invokes RemoveLastCellCommand on the picked menu: CellCount " + cells + " to " + (cells - 1) + ", read on a fresh connection" });

        // Remove (16479-16481): RemoveMenuCommand removes the picked menu
        // and picks the last one left (PadViewModel.cs 6516-6528 at bb59658c8).
        B.step("Remove");
        await moreItem("Remove");   // Common_Remove
        await B.waitFor(function () {
            var p = now();
            return menuIds(p).length === baseline + 1 && menuIds(p).indexOf(first) < 0 && idOf(p.SelectedMenu) === copy;
        }, 8000, "the first menu's removal");
        added = added.filter(function (id) { return id !== first; });
        await editorShows(copy, "after Remove");
        await boxReads("after Remove", function (f) {
            var p = f.obj(pad.$id);
            if (menuIds(p).length !== baseline + 1 || menuIds(p).indexOf(first) >= 0) return "still lists the removed menu";
            if (idOf(p.SelectedMenu) !== copy) return "has another menu picked";
        });
        out.records.push({ line: 16479, check: "Remove invokes RemoveMenuCommand: the slot's menus " + (baseline + 2) + " to " + (baseline + 1) + ", the last one left picked, read on a fresh connection" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            // An open menu closes on a press outside it (pad-kit.js contextMenu).
            if (document.querySelector(".kit-menu-popup")) document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
            if (pad && !made && M.byId(pad.$id)) {
                for (var i = 0; i < added.length; i++) {
                    var id = added[i];
                    if (menuIds(now()).indexOf(id) < 0) continue;
                    M.set(now(), "SelectedMenu", M.byId(id));
                    await B.waitFor(function () { return idOf(now().SelectedMenu) === id; }, 5000, "a test menu to be picked");
                    M.invoke(now(), "RemoveMenuCommand");
                    await B.waitFor(function () { return menuIds(now()).indexOf(id) < 0; }, 8000, "a test menu's removal");
                }
                var after = await B.fresh();
                if (menuIds(after.obj(pad.$id)).length !== baseline) throw new Error("a fresh connection reads " + menuIds(after.obj(pad.$id)).length + " menus, not " + baseline);
                out.notes.push("clean-up: the test menus were removed, and a fresh connection reads " + baseline + " menus");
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
