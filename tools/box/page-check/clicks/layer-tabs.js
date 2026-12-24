// Checks a layer tab's menu (Views/PadPage.xaml 3066-3094) and the rename
// popup (3694-3723) on a box. The run makes slot 1 as Add a Controller's
// Xbox tile does when the box lists no slot (MainWindow.xaml.cs
// 6264-6281 at bb59658c8), and adds two layers through the box's calls for PadForge's
// Shift Layer window (AddShiftLayer_Click, PadPage.xaml.cs 3239-3291), as
// clicks/shift-layers.js does. The window's own controls are
// clicks/shift-window.js's. While the first layer is shown it turns on
// NoInherit for the first grid row, as the row's switch does (PadPage.xaml
// 1639-1640). The box's
// 250 ms save writes each grid row into the shown layer's rows, NoInherit
// with it (SettingsService.cs 6229 and 1191-1252).
//
// Every check then goes through the page. A right press on a tab opens its
// menu at the pointer, and a click on an item runs it. Configure Activator
// opens the Shift Layer window on the tab's layer (PadPage.xaml.cs
// 3394-3538), which the page draws, and the run closes it with the
// window's Cancel. Rename opens the popup (3648-3688), and on the Base tab
// it opens Base's window (3654-3658), which Escape closes. The run checks
// the popup's hint for an
// emptied box and for the other layer's name, Save, Cancel, Enter and
// Escape in its box (3690-3754), and a press outside it. Copy, Paste and
// Clear (3801-3912) are read through the first grid row's NoInherit, which
// the grid takes from the shown layer's row (InputService.cs 8617-8620).
// Copy on the first layer and Paste on the second give the second the
// first's row, Clear takes it off, and a second Paste puts it back. The run
// then reads the row on Base, and Copy on Base with Paste on the second
// layer give the second layer Base's value. Copy keeps the rows whose mask
// is the tab's (3810-3818), and a row's mask is Base unless set
// (PadForge.Engine Data/MappingRow.cs 43). Each change is read back on a
// fresh connection.
//
// Delete Layer runs with Base shown. From the second layer's tab it opens
// PadForge's confirm (ConfirmAndDeleteLayer, PadPage.xaml.cs 3914-3972),
// the pad's ConfirmDialog, which the page draws over the page, and the run
// answers it with Escape, then with Enter while no button holds the
// keyboard, then with the action, which deletes the layer. While the first
// confirm is open, a Rename Layer call sent past the page must open
// nothing, since the box refuses calls outside an open dialog. The window's
// Delete Layer, from Configure Activator on the first layer's tab, closes
// the window and opens the confirm (3460-3464), which the run cancels. The
// delete draws the tabs anew (3966-3969), which leaves no control with the
// keyboard, so a left press gives the Base tab the keyboard again first.
// Last, with the first layer shown, the window's Delete Layer and the
// confirm's action delete it, and the slot shows Base (3966). PadForge's
// switch to Base saves the shown grid first, under the deleted mask
// (PadViewModel.cs 2782-2783, InputService.cs 11351-11355, SettingsService.cs
// 6229 and 1201-1232), so the slot keeps rows of a layer it no longer has.
// A slot the run made takes them with it. After a run on a slot that was
// there before, put the settings back from a copy.
//
// The keyboard goes where WPF puts it. PadForge's window clears it on a
// press outside a ComboBox, a text box, a PasswordBox or a ListBox
// (MainWindow.xaml.cs 182-208), and a tab takes it back on a left press
// only (ButtonBase.cs 412-422). Once a right-press menu has gone, the
// window hands the keyboard to the control that held it last, while that
// control is in the window (KeyboardDevice.cs 636-643, FrameworkElement.cs
// 5321-5340, FocusManager.cs 128-151). A menu that Shift+F10 raised gives
// it back to what held it (ContextMenu.cs 592-621). The popup's box is the
// last to hold it before the popup goes (Popup.cs 1668-1695), so no
// control holds it after. The run's presses are scripted, and a scripted
// press moves no focus in a browser. The run checks that the page cancels
// the right button's press and lets the left button's through, gives a tab
// the focus at each left press as the browser then does, and reads where
// the keyboard is after each menu and each close of the popup.
//
// At the end the run closes whatever it left open, shows Base, deletes each
// layer through PadForge's confirm, and removes the slot if it made it,
// whatever happened before. A delete runs only while Base is shown, since
// the delete of a shown layer writes its grid back under the deleted mask.
// The notes name no slot, device or layer: they give
// counts, indexes and PadForge's own words.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var PAGE = "Views/PadPage.xaml";
    var out = B.result(PAGE);
    var slot = args.slot || 1;
    // The test layers' names: the two added, then the rename's, then the
    // names typed before Cancel and Escape.
    var NAMES = ["PageCheckA", "PageCheckB", "PageCheckC", "PageCheckD", "PageCheckE"];
    var pad = null, made = false, masks = [], maskA = null, maskB = null, row = null, tabs0 = 0, tabs2 = 0, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function many(n, one, more) { return n + " " + (n === 1 ? one : more); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function sameObj(a, b) { return !!a && !!b && idOf(a) !== undefined && idOf(a) === idOf(b); }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function tabsNow() { return list(now().LayerTabs).map(deref).filter(Boolean); }
    function tabOf(mask) { return tabsNow().filter(function (t) { return t.LayerMask === mask; })[0] || null; }
    function popNow() { var p = deref(now().RenameLayerPopup); return p && typeof p === "object" ? p : null; }
    function rowNow() { return M.byId(row); }
    function confirmOpen() { var c = deref(now().ConfirmDialog); return c && typeof c === "object" ? c : null; }
    function winNow() { var w = deref(now().ShiftDialog); return w && typeof w === "object" && w.$id !== undefined ? M.byId(w.$id) : null; }

    // What a fresh connection reads.
    function fDeref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function fTabs(f) { return list(f.get(pad.$id, "LayerTabs")).map(function (t) { return fDeref(f, t); }).filter(Boolean); }
    function fTab(f, mask) { return fTabs(f).filter(function (t) { return t.LayerMask === mask; })[0] || null; }
    function fPop(f) { return fDeref(f, f.get(pad.$id, "RenameLayerPopup")) || null; }
    function fWin(f) { var w = fDeref(f, f.get(pad.$id, "ShiftDialog")); return w && typeof w === "object" ? w : null; }
    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }
    function record(line, check) { out.records.push({ file: PAGE, line: line, check: check }); }
    function recordIn(file, line, check) { out.records.push({ file: file, line: line, check: check }); }
    var CONFIRM = "Views/ConfirmDialog.xaml", WIN = "Views/ShiftActivatorDialog.xaml";

    function q(sel) { return document.querySelector(sel); }
    function tabButton(mask) {
        var all = document.querySelectorAll("button.segment[data-mask]");
        for (var i = 0; i < all.length; i++) if (all[i].getAttribute("data-mask") === mask) return all[i];
        return null;
    }
    // Where the keyboard is, for a failure's words: no control, a tab by
    // its place in the row, or the control's class.
    function where() {
        var a = document.activeElement;
        if (!a || a === document.body) return "no control";
        var all = Array.prototype.slice.call(document.querySelectorAll("button.segment[data-mask]"));
        var i = all.indexOf(a);
        return i >= 0 ? "tab " + (i + 1) + " of " + all.length : (a.className || a.tagName);
    }
    function menuPopup() { return q(".kit-menu-popup"); }
    function menuItems() { var p = menuPopup(); return p ? Array.prototype.slice.call(p.querySelectorAll(".kit-menu > .kit-menu-item")) : []; }
    function popEl() { return q(".pm-rename-pop:not(.closing)"); }

    // The Shift Layer window, worked through its members as
    // shift-layers.js does while the page draws it: the name, the first
    // input the picker lists, then Save, which adds the layer and shows
    // it. The new layer is known by its tab, not by the
    // count, since a slot's tab list starts empty and the first rebuild
    // puts Base in it too (PadViewModel.cs 2837 and 2895-2919).
    async function addLayer(name) {
        var maskWas = now().ActiveLayerMask;
        M.invoke(now(), "AddShiftLayer_Click");
        var w = await B.waitFor(function () { var x = now().ShiftDialog; return x && typeof x === "object" && M.byId(x.$id); }, 8000, "the Shift Layer window");
        M.set(w, "LayerNameBoxText", name);
        await B.waitFor(function () { return M.byId(w.$id).LayerNameBoxText === name; }, 5000, "the window's name");
        var pick = null;
        list(M.byId(w.$id).InputComboGroups).some(function (g) {
            var items = list((deref(g) || {}).Items);
            if (items.length) { pick = items[0]; return true; }
            return false;
        });
        if (!pick) throw new Error("the window's input picker lists no input");
        M.set(M.byId(w.$id), "InputComboSelectedItem", pick);
        await B.waitFor(function () {
            var x = M.byId(w.$id);
            return x.InputPlaceholderVisible === false && sameObj(x.InputComboSelectedItem, pick);
        }, 5000, "the picked input");
        M.invoke(M.byId(w.$id), "SaveButton_Click");
        await B.waitFor(function () { return !now().ShiftDialog; }, 8000, "Save to close the window");
        var mask = await B.waitFor(function () {
            var m = now().ActiveLayerMask;
            return m && m !== "Base" && m !== maskWas && masks.indexOf(m) < 0 && !!tabOf(m) && !!tabOf("Base") && m;
        }, 8000, "the new layer");
        masks.push(mask);
        return mask;
    }

    // A right press on a tab as the browser reports one on Windows: the
    // press and the release, then the context menu at the pointer. The
    // page cancels the press, as a browser gives a pressed button the
    // focus, which a WPF button takes on the left button only.
    async function rightPress(node, what) {
        B.reachable(node, what);
        var r = node.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        var target = document.elementFromPoint(x, y);
        var o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 2 };
        var p = { pointerId: 1, pointerType: "mouse", isPrimary: true };
        target.dispatchEvent(new PointerEvent("pointerdown", Object.assign({ buttons: 2 }, o, p)));
        if (target.dispatchEvent(new MouseEvent("mousedown", Object.assign({ buttons: 2 }, o)))) throw new Error("the page lets the right button's press on " + what + " through, so a browser gives the tab the focus");
        target.dispatchEvent(new PointerEvent("pointerup", Object.assign({ buttons: 0 }, o, p)));
        target.dispatchEvent(new MouseEvent("mouseup", Object.assign({ buttons: 0 }, o)));
        target.dispatchEvent(new MouseEvent("contextmenu", Object.assign({ buttons: 0 }, o)));
        await B.sleep(0);
        return { x: x, y: y };
    }

    // The menu the keyboard raises on the tab that holds it: Shift+F10 on
    // the tab, then the context menu with no press before it.
    async function keyMenu(node, what) {
        B.reachable(node, what);
        if (document.activeElement !== node) throw new Error("the keyboard is not on the tab before " + what + ": it is on " + where());
        var r = node.getBoundingClientRect();
        var o = { bubbles: true, cancelable: true, composed: true };
        node.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: "F10", code: "F10", shiftKey: true }, o)));
        node.dispatchEvent(new MouseEvent("contextmenu", Object.assign({ button: 0, buttons: 0, clientX: Math.round(r.left + r.width / 2), clientY: Math.round(r.top + r.height / 2) }, o)));
        await B.sleep(0);
    }

    // The tab's menu: six items, each enabled. After a right press its top left
    // is at the pointer, and after Shift+F10 it stands centered on the tab
    // where the tab stood as the menu opened (PopupControlService.cs
    // 1006-1015), each unless the window's edge moved it. The menu slides
    // in over 167 ms (pad-kit.css, kit-menu-open), so it is measured after.
    async function openMenu(mask, what, byKey) {
        if (menuPopup()) throw new Error("a menu is open before " + what);
        var tb = tabButton(mask);
        var at = byKey ? await keyMenu(tb, what) : await rightPress(tb, what), r = tb.getBoundingClientRect();
        await B.waitFor(function () { return menuItems().length === 6; }, 3000, "the menu after " + what);
        await B.sleep(250);
        await B.waitFor(function () { return menuPopup() && menuPopup().getAnimations({ subtree: true }).length === 0; }, 3000, "the slide of the menu after " + what);
        var box = menuPopup().getBoundingClientRect(), m = menuPopup().querySelector(".kit-menu").getBoundingClientRect();
        var vw = document.documentElement.clientWidth, vh = document.documentElement.clientHeight;
        var atPointer = false, centered = false;
        if (byKey) {
            var dx = Math.abs(m.left + m.width / 2 - (r.left + r.width / 2)), dy = Math.abs(m.top + m.height / 2 - (r.top + r.height / 2));
            centered = dx <= 1 && dy <= 1;
            if ((dx > 1 && box.left > 0.5 && box.right < vw - 0.5) || (dy > 1 && box.top > 0.5 && box.bottom < vh - 0.5)) throw new Error("the menu after " + what + " does not stand centered on the tab");
        } else {
            atPointer = Math.abs(m.left - at.x) <= 1 && Math.abs(m.top - at.y) <= 1;
            if (!atPointer && m.right < vw - 1 && m.bottom < vh - 1) throw new Error("the menu after " + what + " does not stand at the pointer: " + Math.round(m.left - at.x) + " across and " + Math.round(m.top - at.y) + " down from it");
        }
        var off = menuItems().map(function (n) { return n.getAttribute("aria-disabled") === "true"; });
        var want = [false, false, false, false, false, false];
        if (text(off) !== text(want)) throw new Error("the menu after " + what + " has disabled items " + text(off) + ", not " + text(want));
        return { items: menuItems(), atPointer: atPointer, centered: centered };
    }

    // A click on an enabled item: one call of the command on the slot with
    // its argument, and the menu closes.
    async function runItem(items, at, command, argOk, what) {
        var heard = B.asks([command]);
        try { B.click(items[at], what); } finally { var got = heard.stop(); }
        if (got.length !== 1 || got[0].id !== pad.$id || !argOk(got[0].arg)) throw new Error(what + " sent " + got.length + " " + command + " calls, not one on the slot with its argument");
        await B.waitFor(function () { return !menuPopup(); }, 2000, "the menu to close after " + what);
    }
    function maskArg(mask) { return function (a) { return !!a && a.mask === mask; }; }

    // Rename from a layer's tab: the box opens the popup with the layer's
    // name, and the page shows it under the tab with the name selected.
    async function openRename(mask, name, what) {
        var menu = await openMenu(mask, what);
        await runItem(menu.items, 1, "ShiftLayer_Rename_Click", maskArg(mask), "Rename Layer after " + what);
        await B.waitFor(function () { var p = popNow(); return p && p.IsOpen === true; }, 8000, "RenameLayerPopup open on the page's model after " + what);
        var el = await B.waitFor(function () { var e = popEl(); return shown(e) && e; }, 3000, "the popup to show after " + what);
        var input = el.querySelector(".pm-rename-box");
        if (input.value !== name) throw new Error("the popup's box holds " + text(input.value) + " after " + what);
        if (document.activeElement !== input || input.selectionStart !== 0 || input.selectionEnd !== input.value.length) throw new Error("the popup's box does not hold the keyboard with its text selected after " + what);
        return { el: el, input: input, menu: menu };
    }

    // The Shift Layer window after an item opened it: the pad's ShiftDialog
    // on the page's model, and the page's window with its name box.
    async function windowOpened(what) {
        var w = await B.waitFor(winNow, 8000, "the pad's ShiftDialog on the page's model after " + what);
        var d = await B.waitFor(function () {
            var x = q(".sh-dialog");
            return shown(x) && shown(x.querySelector(".sh-name")) && x;
        }, 5000, "the Shift Layer window to show after " + what);
        return { obj: w, el: d, name: d.querySelector(".sh-name"), del: d.querySelector(".sh-delete") };
    }
    // The window gone: ShiftDialog null on the page's model and on a fresh
    // connection, and the page's window gone.
    async function windowGone(what, check) {
        await B.waitFor(function () { return !now().ShiftDialog; }, 8000, "the pad's ShiftDialog null after " + what);
        await B.waitFor(function () { return !q(".sh-dialog"); }, 3000, "the window to go after " + what);
        await boxReads("after " + what, function (f) { return fWin(f) ? "reads the window open" : check(f); });
    }

    // The confirm on the page after an item or Delete Layer opened it: the
    // pad's ConfirmDialog on the page's model, and the page's confirm with
    // the box's words, Cancel holding the keyboard and the page under it
    // turned off. The confirm's layer is the page's last part.
    async function confirmShown(what) {
        var c = await B.waitFor(confirmOpen, 8000, "the pad's ConfirmDialog on the page's model after " + what);
        var d = await B.waitFor(function () {
            var x = q(".cf-dialog");
            return shown(x) && !q(".sh-dialog") && x;
        }, 5000, "the confirm to show after " + what);
        var foot = Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot > button"));
        var cancel = foot[0], act = foot[1];
        if (d.querySelector(".pr-dlg-title").textContent !== c.Title) throw new Error("the confirm's title is not the box's after " + what);
        if (d.querySelector(".pr-dlg-subtitle").textContent !== c.Subtitle) throw new Error("the line under the confirm's title is not the box's after " + what);
        if (shown(d.querySelector(".cf-detail")) !== (c.DetailTextVisible === true)) throw new Error("the confirm's detail shows other than the box says after " + what);
        if (foot.length !== 2 || cancel.textContent !== c.CancelButtonContent || act.textContent !== c.ActionButtonContent || !act.classList.contains("ember-destructive"))
            throw new Error("the confirm's foot is not Cancel then the action in the danger look after " + what);
        if (document.activeElement !== cancel) throw new Error("Cancel does not hold the keyboard after " + what + ": " + where());
        var layer = d.closest(".pr-dialog-layer");
        var live = Array.prototype.filter.call(document.body.children, function (n) {
            // The spoken line stays on: it is what a screen reader hears under a dialog (pages/profiles.js, mountWindow).
            return n !== layer && n.tagName !== "SCRIPT" && n.id !== "live-said" && !n.hasAttribute("inert");
        });
        if (live.length || document.body.lastElementChild !== layer) throw new Error("the page under the confirm is not turned off after " + what);
        return { obj: c, el: d, cancel: cancel, act: act };
    }
    // The confirm gone: ConfirmDialog null on the page's model and on a
    // fresh connection, the page's confirm gone and nothing left turned off.
    async function confirmGone(what, check) {
        await B.waitFor(function () { return !now().ConfirmDialog; }, 8000, "the pad's ConfirmDialog null after " + what);
        await B.waitFor(function () { return !q(".cf-dialog"); }, 3000, "the confirm to go after " + what);
        if (document.querySelector("body > [inert]")) throw new Error("part of the page stays turned off after " + what);
        return boxReads("after " + what, function (f) {
            return fDeref(f, f.get(pad.$id, "ConfirmDialog")) ? "reads the confirm open" : check(f);
        });
    }

    // No control holds the keyboard: the page's own body has it, as the main
    // window has it in PadForge.
    function noKeyboard(what) {
        var a = document.activeElement;
        if (a && a !== document.body) throw new Error("a control holds the keyboard " + what + ": " + where());
    }

    // A left press on a tab: the page lets the press through, and the
    // browser gives the tab the focus, which the run does here in the
    // browser's place. The click shows the tab's layer
    // (ShiftLayerTab_Click, PadPage.xaml.cs 3321-3328).
    function leftPress(node, what) {
        B.reachable(node, what);
        var r = node.getBoundingClientRect(), x = Math.round(r.left + r.width / 2), y = Math.round(r.top + r.height / 2);
        var target = document.elementFromPoint(x, y);
        var o = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, button: 0 };
        var p = { pointerId: 1, pointerType: "mouse", isPrimary: true };
        target.dispatchEvent(new PointerEvent("pointerdown", Object.assign({ buttons: 1 }, o, p)));
        if (!target.dispatchEvent(new MouseEvent("mousedown", Object.assign({ buttons: 1 }, o)))) throw new Error("the page cancels the left button's press on " + what + ", so a browser leaves the tab without the focus");
        node.focus();
        target.dispatchEvent(new PointerEvent("pointerup", Object.assign({ buttons: 0 }, o, p)));
        target.dispatchEvent(new MouseEvent("mouseup", Object.assign({ buttons: 0 }, o)));
        B.click(node, what);
    }

    // Text in the popup's box, as typing over its selected text leaves it.
    function typeInto(input, value, what) {
        B.reachable(input, what);
        input.focus();
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    // A close by the box: IsOpen false on the page's model and on a fresh
    // connection, the layer's name as given, and the popup gone after its
    // fade, with no control holding the keyboard.
    async function renameClosed(mask, name, what) {
        await B.waitFor(function () { var p = popNow(); return p && p.IsOpen === false; }, 8000, "RenameLayerPopup closed on the page's model after " + what);
        await B.waitFor(function () { return !q(".pm-rename-pop"); }, 3000, "the popup to go after " + what);
        noKeyboard("after " + what);
        await boxReads("after " + what, function (f) {
            var p = fPop(f), t = fTab(f, mask);
            if (!p || p.IsOpen !== false) return "reads the popup open";
            if (!t || t.LayerName !== name) return "reads the tab's name " + text(t && t.LayerName);
        });
        if (tabButton(mask).textContent !== name) throw new Error("the tab shows " + text(tabButton(mask).textContent) + " after " + what);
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
        out.notes.push((made ? "the run made the slot" : "the slot was there") + ", with " + many(tabs0, "layer tab", "layer tabs"));
        location.hash = "#/pad/" + slot;
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[0];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Buttons section");

        // Two layers, NoInherit on for the first grid row of the first.
        B.step("the layers");
        maskA = await addLayer(NAMES[0]);
        var first = deref(list(now().Mappings)[0]);
        if (!first) throw new Error("the slot's grid is empty");
        row = first.$id;
        await boxReads("with the first layer shown", function (f) {
            if (f.get(pad.$id, "MappingsViewLoaded") !== true) return "reads MappingsViewLoaded " + text(f.get(pad.$id, "MappingsViewLoaded")) + ", so the box writes no layer rows";
            if (!f.obj(row) || f.obj(row).NoInherit !== false) return "reads the first grid row's NoInherit other than false";
        });
        M.set(rowNow(), "NoInherit", true);
        await B.waitFor(function () { return rowNow().NoInherit === true; }, 5000, "NoInherit on the first grid row");
        await B.sleep(1500);
        await boxReads("after NoInherit was set", function (f) { if (f.obj(row).NoInherit !== true) return "reads the first grid row's NoInherit false"; });
        maskB = await addLayer(NAMES[1]);
        await B.waitFor(function () { return rowNow().NoInherit === false; }, 5000, "the second layer's first grid row");
        await boxReads("with the second layer shown", function (f) {
            if (f.get(pad.$id, "ActiveLayerMask") !== maskB) return "reads the slot on another layer";
            if (f.obj(row).NoInherit !== false) return "reads the first grid row's NoInherit true";
        });
        tabs2 = tabsNow().length;
        out.notes.push("the run added 2 layers, " + tabs2 + " tabs, and the first grid row's NoInherit reads true on the first layer and false on the second");
        await B.waitFor(function () { return shown(tabButton("Base")) && shown(tabButton(maskA)) && shown(tabButton(maskB)); }, 8000, "the page's layer tabs");

        // Rename Layer (3071), on the first layer's tab while the second is
        // shown.
        B.step("Rename");
        leftPress(tabButton(maskB), "the second layer's tab");
        var menu = await openMenu(maskA, "a right press on the first layer's tab");
        var words = menu.items.map(function (n) { return n.textContent; });
        out.notes.push("a tab's menu reads " + text(words) + ", each item enabled");
        await runItem(menu.items, 1, "ShiftLayer_Rename_Click", maskArg(maskA), "Rename Layer");
        await B.waitFor(function () { var p = popNow(); return p && p.IsOpen === true; }, 8000, "RenameLayerPopup open on the page's model");
        var el = await B.waitFor(function () { var e = popEl(); return shown(e) && e; }, 3000, "the popup to show");
        var input = el.querySelector(".pm-rename-box"), hint = el.querySelector(".pm-rename-hint");
        await boxReads("after Rename Layer", function (f) {
            var p = fPop(f);
            if (!p || p.IsOpen !== true) return "reads the popup closed";
            if (p.Text !== NAMES[0]) return "reads Text other than the layer's name";
            if (p.HintVisible === true) return "reads the hint shown";
        });
        if (input.value !== NAMES[0]) throw new Error("the popup's box does not hold the layer's name");
        if (document.activeElement !== input || input.selectionStart !== 0 || input.selectionEnd !== input.value.length) throw new Error("the popup's box does not hold the keyboard with the name selected");
        if (shown(hint)) throw new Error("the hint shows as the popup opens");
        var t = tabButton(maskA).getBoundingClientRect(), pr = el.getBoundingClientRect();
        var under = Math.abs(pr.top - t.bottom) <= 1, over = Math.abs(pr.bottom - t.top) <= 1;
        var leftOk = Math.abs(pr.left - t.left) <= 1 || Math.abs(pr.right - document.documentElement.clientWidth) <= 1;
        if (!leftOk || (!under && !over)) throw new Error("the popup does not stand under or over the tab");
        var renameSaid = "a right press on a layer's tab opens its menu " + (menu.atPointer ? "at the pointer" : "inside the window's edge") +
            ". Rename Layer sends ShiftLayer_Rename_Click with the tab's mask: RenameLayerPopup's IsOpen true, " +
            "Text the layer's name and the hint hidden, read on a fresh connection. The popup stands " + (under ? "under" : "over") +
            " the tab, its box holding the keyboard with the name selected. The page cancels each right press on a tab, so the browser leaves the keyboard where it was";

        // The hint (3706): an emptied box, then the other layer's name by
        // Enter. Each keeps the popup open with the box holding the keyboard.
        B.step("an emptied box");
        typeInto(input, "", "the popup's box");
        var hs = B.asks(["RenameLayerSave_Click"]);
        try { B.click(el.querySelector(".pm-rename-save"), "Save"); } finally { var gs = hs.stop(); }
        if (gs.length !== 1 || !gs[0].arg || gs[0].arg.text !== "") throw new Error("Save sent " + gs.length + " RenameLayerSave_Click calls, not one with the emptied text");
        await B.waitFor(function () { var p = popNow(); return p && p.HintVisible === true && !!p.HintText; }, 8000, "the hint on the page's model");
        var required = popNow().HintText;
        await B.waitFor(function () { return shown(hint) && hint.textContent === required; }, 3000, "the hint to show");
        await boxReads("after Save with the box emptied", function (f) {
            var p = fPop(f);
            if (!p || p.IsOpen !== true || p.HintVisible !== true || p.HintText !== required) return "reads the popup without the hint";
        });
        if (document.activeElement !== input) throw new Error("the box lost the keyboard after Save with the box emptied");

        B.step("a taken name");
        typeInto(input, NAMES[1], "the popup's box");
        var he = B.asks(["RenameLayerSave_Click"]), took;
        try { took = await B.press(input, "Enter", "the popup's box"); } finally { var ge = he.stop(); }
        if (!took) throw new Error("Enter in the popup's box was left to the browser");
        if (ge.length !== 1 || !ge[0].arg || ge[0].arg.text !== NAMES[1]) throw new Error("Enter sent " + ge.length + " RenameLayerSave_Click calls, not one with the box's text");
        await B.waitFor(function () { var p = popNow(); return p && p.HintVisible === true && !!p.HintText && p.HintText !== required; }, 8000, "the taken-name hint on the page's model");
        var taken = popNow().HintText;
        await B.waitFor(function () { return shown(hint) && hint.textContent === taken; }, 3000, "the taken-name hint to show");
        await boxReads("after Enter with a taken name", function (f) {
            var p = fPop(f), tb = fTab(f, maskA);
            if (!p || p.IsOpen !== true || p.HintVisible !== true || p.HintText !== taken) return "reads the popup without the taken-name hint";
            if (!tb || tb.LayerName !== NAMES[0]) return "reads the layer renamed";
        });
        if (document.activeElement !== input || input.selectionStart !== 0 || input.selectionEnd !== input.value.length) throw new Error("the box does not hold the keyboard with its text selected after a taken name");
        record(3706, "Save with the box emptied sends RenameLayerSave_Click with \"\": HintVisible true with HintText " + text(required) +
            " and the popup still open, read on a fresh connection. Enter in the box with another layer's name sends that name: HintText " + text(taken) +
            " and the layer's name unchanged, read on a fresh connection. The page shows each hint under the box, which keeps the keyboard, its text selected after the second");

        // Save (3715) with a new name. PadForge keeps the layer's mask and
        // shows the layer (3737-3743).
        B.step("Save");
        typeInto(input, NAMES[2], "the popup's box");
        var hv = B.asks(["RenameLayerSave_Click"]);
        try { B.click(el.querySelector(".pm-rename-save"), "Save"); } finally { var gv = hv.stop(); }
        if (gv.length !== 1 || !gv[0].arg || gv[0].arg.text !== NAMES[2]) throw new Error("Save sent " + gv.length + " RenameLayerSave_Click calls, not one with the new name");
        await B.waitFor(function () { var tb = tabOf(maskA); return tb && tb.LayerName === NAMES[2] && now().ActiveLayerMask === maskA; }, 8000, "the rename on the page's model");
        await renameClosed(maskA, NAMES[2], "Save with a new name");
        await boxReads("after the rename", function (f) {
            if (f.get(pad.$id, "ActiveLayerMask") !== maskA) return "reads the slot on another layer";
            if (fTabs(f).length !== tabs2) return "reads " + fTabs(f).length + " tabs, not " + tabs2;
            if (f.obj(row).NoInherit !== true) return "reads the renamed layer's first grid row without NoInherit";
        });
        record(3715, "Save with a new name sends RenameLayerSave_Click with it: the tab of the same mask reads the new name, the slot shows that layer with its first grid row's NoInherit on, " +
            "the tabs number as before, and RenameLayerPopup's IsOpen reads false, read on a fresh connection. With the keyboard on the shown layer's tab before Rename, " +
            "the popup fades out and takes the keyboard with it, so no control holds it after, the tab included, and the tab shows the new name");

        // Copy from a right press while no control holds the keyboard: the
        // menu finds no control to give it back to, and the window holds
        // none, since its hold on the popup's box went with the popup
        // (FocusManager.cs 128-151). Copy changes nothing shown, and the
        // Copy on the first layer below copies its rows again.
        B.step("Copy after Save");
        var m0 = await openMenu(maskA, "a right press on the first layer's tab after Save");
        await runItem(m0.items, 2, "ShiftLayer_Copy_Click", maskArg(maskA), "Copy on the first layer's tab after Save");
        noKeyboard("when the menu has gone after Copy after Save");
        await B.sleep(1500);
        noKeyboard("once the box has answered Copy after Save");
        out.notes.push("Copy from a right press just after Save leaves no control with the keyboard, when the menu has gone and once the box has answered");

        // Cancel (3720), then Escape and a press outside, each with another
        // name typed.
        B.step("Cancel");
        leftPress(tabButton(maskA), "the first layer's tab");
        var r2 = await openRename(maskA, NAMES[2], "a second right press on the layer's tab");
        // A phone that is turned: the popup keeps its text and stays on the page.
        var turned = [];
        for (var size of [[1100, 600], [390, 700], [667, 330]]) {
            await B.viewSize(size[0], size[1]);
            await B.sleep(400);
            var pr = r2.el.getBoundingClientRect();
            if (!r2.el.isConnected || pr.left < 0 || pr.right > innerWidth || pr.top < 0 || pr.bottom > innerHeight) turned.push(size.join(" by ") + ": " + [pr.left, pr.top, pr.right, pr.bottom].map(Math.round).join(", "));
        }
        await B.viewSize();
        await B.sleep(300);
        if (turned.length) throw new Error("the rename popup stands off the page at " + turned.join(" and "));
        typeInto(r2.input, NAMES[3], "the popup's box");
        var hc = B.asks(["RenameLayerCancel_Click", "RenameLayerSave_Click"]);
        try { B.click(r2.el.querySelector(".pm-rename-cancel"), "Cancel"); } finally { var gc = hc.stop(); }
        if (gc.length !== 1 || gc[0].command !== "RenameLayerCancel_Click" || gc[0].arg !== undefined) throw new Error("Cancel sent " + gc.length + " calls, not one RenameLayerCancel_Click with no argument");
        await renameClosed(maskA, NAMES[2], "Cancel");
        record(3720, "Cancel, with another name typed, sends RenameLayerCancel_Click: RenameLayerPopup's IsOpen false and the layer's name unchanged, read on a fresh connection. " +
            "With the keyboard on the shown layer's tab before Rename, the popup fades out and takes the keyboard with it, so no control holds it after, the tab included");

        B.step("Escape");
        leftPress(tabButton(maskA), "the first layer's tab");
        var r3 = await openRename(maskA, NAMES[2], "a third right press on the layer's tab");
        typeInto(r3.input, NAMES[4], "the popup's box");
        var hx = B.asks(["RenameLayerCancel_Click", "RenameLayerSave_Click"]), tookEsc;
        try { tookEsc = await B.press(r3.input, "Escape", "the popup's box"); } finally { var gx = hx.stop(); }
        if (!tookEsc) throw new Error("Escape in the popup's box was left to the browser");
        if (gx.length !== 1 || gx[0].command !== "RenameLayerCancel_Click") throw new Error("Escape sent " + gx.length + " calls, not one RenameLayerCancel_Click");
        await renameClosed(maskA, NAMES[2], "Escape");
        record(3703, "the box opens on the layer's name, selected and holding the keyboard. Its text goes with Save: emptied, or another layer's name, it keeps the popup open with a hint, " +
            "and a new name renames the layer, read on a fresh connection. Enter in the box sends its text as Save does, and Escape sends RenameLayerCancel_Click, " +
            "which closes the popup with the name unchanged, read on a fresh connection");

        B.step("a press outside");
        leftPress(tabButton(maskA), "the first layer's tab");
        var r4 = await openRename(maskA, NAMES[2], "a fourth right press on the layer's tab");
        var px = 20, py = 20, hit = document.elementFromPoint(px, py);
        if (!hit || r4.el.contains(hit)) throw new Error("no point outside the popup");
        var reached = 0;
        function seen() { reached++; }
        hit.addEventListener("click", seen);
        var ho = B.asks(["RenameLayerCancel_Click", "RenameLayerSave_Click"]);
        try {
            var po = { bubbles: true, cancelable: true, composed: true, clientX: px, clientY: py, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true };
            hit.dispatchEvent(new PointerEvent("pointerdown", Object.assign({ buttons: 1 }, po)));
            hit.dispatchEvent(new PointerEvent("pointerup", Object.assign({ buttons: 0 }, po)));
            hit.dispatchEvent(new MouseEvent("click", Object.assign({ buttons: 0 }, po)));
        } finally { var go = ho.stop(); hit.removeEventListener("click", seen); }
        if (go.length !== 1 || go[0].command !== "RenameLayerCancel_Click") throw new Error("the press outside sent " + go.length + " calls, not one RenameLayerCancel_Click");
        if (reached) throw new Error("the press outside the popup reached the page");
        await B.waitFor(function () { var p = popNow(); return p && p.IsOpen === false; }, 8000, "RenameLayerPopup closed after the press outside");
        await B.waitFor(function () { return !q(".pm-rename-pop"); }, 3000, "the popup to go after the press outside");
        noKeyboard("after the press outside");
        await boxReads("after the press outside", function (f) {
            var p = fPop(f), tb = fTab(f, maskA);
            if (!p || p.IsOpen !== false) return "reads the popup open";
            if (!tb || tb.LayerName !== NAMES[2]) return "reads the layer renamed";
        });
        out.notes.push("a press outside the popup sends RenameLayerCancel_Click and its click reaches nothing, no control holds the keyboard after, and a fresh connection reads the popup closed with the name unchanged");

        // Copy (3075), Paste (3081) and Clear (3085), with the second layer
        // shown, read through the first grid row's NoInherit.
        B.step("the second layer");
        leftPress(tabButton(maskB), "the second layer's tab");
        await B.waitFor(function () { return now().ActiveLayerMask === maskB && rowNow().NoInherit === false; }, 8000, "the second layer shown");
        async function rowReads(mask, value, what) {
            await B.waitFor(function () { return now().ActiveLayerMask === mask && rowNow().NoInherit === value; }, 8000, "NoInherit " + value + " on the page's model after " + what);
            await boxReads("after " + what, function (f) {
                if (f.get(pad.$id, "ActiveLayerMask") !== mask) return "reads the slot on another layer";
                var x = f.obj(row);
                if (!x || x.NoInherit !== value) return "reads the first grid row's NoInherit " + text(x && x.NoInherit);
            });
        }
        await rowReads(maskB, false, "showing the second layer");
        // The item runs from the tab's menu, opened while the holder's tab
        // has the keyboard, and the keyboard is back on that tab once the
        // menu has gone.
        var heldBy = null;
        async function layerItem(mask, at, command, what, holder, byKey) {
            var held = tabButton(holder);
            if (!held || document.activeElement !== held) throw new Error("the keyboard is not on the tab the run gave it to before " + command + " on " + what + ": it is on " + where());
            heldBy = { el: held, name: "the tab it was on", command: command + " on " + what };
            var m2 = await openMenu(mask, (byKey ? "Shift+F10 on " : "a right press on ") + what, byKey);
            await runItem(m2.items, at, command, maskArg(mask), command + " on " + what);
            keyboardBack("when the menu has gone");
            return m2;
        }
        // The same tab still has it once the box has answered, and after
        // the members the box sends later have drawn the head again.
        async function keyboardStays() {
            await B.sleep(1500);
            keyboardBack("once the box has answered");
        }
        function keyboardBack(when) {
            var t = heldBy.el;
            if (!t.isConnected || document.activeElement !== t) throw new Error("the keyboard is not on " + heldBy.name + " " + when + " after " + heldBy.command + ": it is on " + where());
        }
        // A tab a left press gave the keyboard keeps it once the box has
        // answered: the switch of layer sets each tab's IsActive and draws
        // no tab anew (PadViewModel.cs 2787-2803).
        async function leftPressHolds(mask, what) {
            heldBy = { el: tabButton(mask), name: "the tab", command: "a left press on " + what };
            await keyboardStays();
        }
        await leftPressHolds(maskB, "the second layer's tab");

        // Configure Activator (3068) on the first layer's tab: the box opens
        // the Shift Layer window on that layer, with Delete Layer, and the
        // window's Cancel closes it with nothing changed (3457). The page
        // gives the keyboard back to the tab that held it before the menu,
        // as WPF's main window gives it to the control that last held it.
        B.step("Configure Activator");
        var mc = await openMenu(maskA, "a right press on the first layer's tab, for Configure Activator");
        await runItem(mc.items, 0, "ShiftLayer_Configure_Click", maskArg(maskA), "Configure Activator on the first layer's tab");
        var cw = await windowOpened("Configure Activator");
        if (cw.name.value !== NAMES[2]) throw new Error("the window's name box holds " + text(cw.name.value) + ", not the layer's name");
        if (!shown(cw.del) || cw.del.disabled) throw new Error("Delete Layer is not shown enabled in the window of a layer");
        await boxReads("after Configure Activator", function (f) {
            var w = fWin(f);
            if (!w) return "reads no window";
            if (w.LayerNameBoxText !== NAMES[2]) return "reads another name in the window";
            if (w.DeleteLayerButtonVisible !== true) return "reads Delete Layer hidden";
        });
        var hk = B.asks(["Cancel", "SaveButton_Click"]);
        try { B.click(cw.el.querySelector(".pr-dlg-foot .pr-dlg-button:not(.ember-primary)"), "the window's Cancel"); } finally { var gk = hk.stop(); }
        if (gk.length !== 1 || gk[0].command !== "Cancel" || gk[0].id !== cw.obj.$id) throw new Error("the window's Cancel sent " + gk.length + " calls, not one Cancel on the window");
        await windowGone("the window's Cancel", function (f) {
            var tb = fTab(f, maskA);
            if (!tb || tb.LayerName !== NAMES[2]) return "reads the layer renamed";
            if (f.get(pad.$id, "ActiveLayerMask") !== maskB) return "reads the slot on another layer";
        });
        heldBy = { el: tabButton(maskB), name: "the second layer's tab", command: "Configure Activator and the window's Cancel" };
        keyboardBack("once the window has gone");
        record(3068, "Configure Activator on a layer's tab, with another layer shown, sends ShiftLayer_Configure_Click with the tab's mask: the pad's ShiftDialog opens on that layer, " +
            "its name in the window and Delete Layer shown, read on a fresh connection, and the page shows the window with Delete Layer. The window's Cancel sends Cancel: " +
            "the window closes with the layer's name and the shown layer as they were, read on a fresh connection, and the keyboard goes back to the tab that held it before the menu");
        B.step("Copy and Paste");
        await layerItem(maskA, 2, "ShiftLayer_Copy_Click", "the first layer's tab", maskB);
        await rowReads(maskB, false, "Copy on the first layer");
        await keyboardStays();
        await layerItem(maskB, 3, "ShiftLayer_Paste_Click", "the second layer's tab", maskB);
        await rowReads(maskB, true, "Paste on the second layer");
        await keyboardStays();
        B.step("Clear");
        var cm = await layerItem(maskB, 4, "ShiftLayer_Clear_Click", "the second layer's tab", maskB, true);
        await rowReads(maskB, false, "Clear on the second layer");
        await keyboardStays();
        B.step("a second Paste");
        await layerItem(maskB, 3, "ShiftLayer_Paste_Click", "the second layer's tab", maskB);
        await rowReads(maskB, true, "a second Paste on the second layer");
        await keyboardStays();

        // Base's own value for the row, read with Base shown, then Copy on
        // the Base tab. Showing the second layer again keeps its pasted row.
        B.step("Base");
        leftPress(tabButton("Base"), "the Base tab");
        await B.waitFor(function () { return now().ActiveLayerMask === "Base"; }, 8000, "Base shown");
        await B.sleep(300);
        var fb = await boxReads("with Base shown", function (f) {
            if (f.get(pad.$id, "ActiveLayerMask") !== "Base") return "reads the slot on another layer";
            if (!f.obj(row) || typeof f.obj(row).NoInherit !== "boolean") return "reads no NoInherit on the first grid row";
        });
        var baseValue = fb.obj(row).NoInherit;
        await leftPressHolds("Base", "the Base tab");
        if (baseValue !== false) throw new Error("the first grid row reads NoInherit " + baseValue + " on Base, so a Paste of Base's rows would not differ from the first layer's");
        await layerItem("Base", 2, "ShiftLayer_Copy_Click", "the Base tab", "Base");
        // Rename Layer on the Base tab: PadForge runs Configure for Base
        // (3654-3658), whose window holds Base's name, color and icon
        // (3403-3420), and opens no rename popup. Delete Layer stays hidden,
        // as the window shows it only for a layer that exists
        // (ShiftActivatorDialog.xaml 74 and .xaml.cs 428-434). Escape in the
        // window closes it.
        B.step("Rename on Base");
        var mb = await openMenu("Base", "a right press on the Base tab, for Rename Layer");
        await runItem(mb.items, 1, "ShiftLayer_Rename_Click", maskArg("Base"), "Rename Layer on the Base tab");
        var bw = await windowOpened("Rename Layer on the Base tab");
        if (shown(bw.del)) throw new Error("Base's window shows Delete Layer");
        if (q(".pm-rename-pop")) throw new Error("Rename Layer on the Base tab opened the rename popup");
        await boxReads("after Rename Layer on the Base tab", function (f) {
            var w = fWin(f), p = fPop(f);
            if (!w) return "reads no window";
            if (w.DeleteLayerButtonVisible === true) return "reads Delete Layer shown in Base's window";
            if (p && p.IsOpen === true) return "reads the rename popup open";
        });
        var hb = B.asks(["Cancel", "SaveButton_Click", "RenameLayerCancel_Click"]), tookB;
        try { tookB = await B.press(bw.name, "Escape", "the name box of Base's window"); } finally { var gb = hb.stop(); }
        if (!tookB) throw new Error("Escape in Base's window was left to the browser");
        if (gb.length !== 1 || gb[0].command !== "Cancel" || gb[0].id !== bw.obj.$id) throw new Error("Escape in Base's window sent " + gb.length + " calls, not one Cancel on the window");
        await windowGone("Escape in Base's window", function (f) {
            if (f.get(pad.$id, "ActiveLayerMask") !== "Base") return "reads the slot on another layer";
        });
        heldBy = { el: tabButton("Base"), name: "the Base tab", command: "Rename Layer on the Base tab and Escape in its window" };
        keyboardBack("once the window has gone");
        record(3071, renameSaid + ". On the Base tab Rename Layer sends ShiftLayer_Rename_Click with Base's mask, and the box opens Base's Shift Layer window, " +
            "with no Delete Layer and the rename popup closed, read on a fresh connection. Escape there sends Cancel: the window closes, read on a fresh connection, " +
            "and the keyboard goes back to the Base tab");
        leftPress(tabButton(maskB), "the second layer's tab");
        await rowReads(maskB, true, "showing the second layer again");
        await leftPressHolds(maskB, "the second layer's tab");
        B.step("Paste of Base's rows");
        await layerItem(maskB, 3, "ShiftLayer_Paste_Click", "the second layer's tab", maskB);
        await rowReads(maskB, baseValue, "Paste after Copy on Base");
        await keyboardStays();

        record(3075, "Copy on a layer's tab sends ShiftLayer_Copy_Click with the tab's mask and changes nothing shown. With the first grid row's NoInherit on for the first layer, " +
            "Copy on that layer's tab and Paste on the shown second layer's tab take the row's NoInherit from false to true. After Clear and a second Paste had it true again, " +
            "Copy on the Base tab, where the row reads NoInherit false, and the same Paste took it to false, so Paste puts what the last Copy kept. Each read on a fresh connection. " +
            "Copy from a right press just after Save leaves no control with the keyboard, when the menu has gone and once the box has answered. " +
            "A right press on the first layer's tab leaves the keyboard on the second layer's tab, which a left press gave it, and the menu gives it back there when it has gone, " +
            "where it stays once the box has answered. With the keyboard on the Base tab from a left press, Copy there gives it back to the Base tab");
        record(3081, "Paste on the shown layer's tab sends ShiftLayer_Paste_Click with the tab's mask and puts the copied rows on the layer: the first grid row's NoInherit false to true " +
            "after Copy on a layer that has it on, true again after Clear with no Copy between, and false after Copy on the Base tab, where it reads false. Each read on a fresh connection. " +
            "With the keyboard on the tab from a left press, each Paste gives it back there when the menu has gone, and it stays there once the box has answered");
        record(3085, "Clear, from the menu Shift+F10 raises on the shown layer's tab, sends ShiftLayer_Clear_Click with the tab's mask and takes the layer's rows off: " +
            "the first grid row's NoInherit, true from a Paste, reads false on a fresh connection. That menu stands centered on the tab" + (cm.centered ? "" : " as far as the window's edge allows") +
            ", and it gives the keyboard back to the tab when it has gone, where it stays once the box has answered");

        // Delete Layer (3090), with Base shown: Escape, then Enter while no
        // button holds the keyboard, each answer Cancel, the default and
        // the cancel (ConfirmDialog.xaml 19-21), and the action deletes.
        B.step("Delete Layer");
        leftPress(tabButton("Base"), "the Base tab");
        await B.waitFor(function () { return now().ActiveLayerMask === "Base"; }, 8000, "Base shown for the delete");
        await leftPressHolds("Base", "the Base tab");
        var dm = await openMenu(maskB, "a right press on the second layer's tab, for Delete Layer");
        await runItem(dm.items, 5, "ShiftLayer_Delete_Click", maskArg(maskB), "Delete Layer on the second layer's tab");
        var c1 = await confirmShown("Delete Layer");
        if (c1.obj.Subtitle.indexOf(NAMES[1]) < 0) throw new Error("the confirm's line does not name the layer");
        await boxReads("after Delete Layer", function (f) {
            var c = fDeref(f, f.get(pad.$id, "ConfirmDialog"));
            if (!c || c.Title !== c1.obj.Title || c.Subtitle !== c1.obj.Subtitle) return "reads another confirm";
            if (!fTab(f, maskB)) return "reads the layer gone before the answer";
        });
        // While the confirm is open the box takes no call outside it, as
        // ShowDialog turns off the main window (Window.cs 344-355, Refuses
        // in model/PageRoot.Profiles.cs). Rename Layer on the first layer's
        // tab, sent past the page, opens no popup and leaves the confirm
        // open. The confirm's own Cancel below is the call that passes.
        M.invoke(now(), "ShiftLayer_Rename_Click", { mask: maskA });
        await B.sleep(1000);
        await boxReads("after Rename Layer sent while the confirm is open", function (f) {
            var p = fPop(f);
            if (p && p.IsOpen === true) return "reads the rename popup open";
            if (!fDeref(f, f.get(pad.$id, "ConfirmDialog"))) return "reads the confirm closed";
        });
        var pk = popNow();
        if (pk && pk.IsOpen === true) throw new Error("the page's model reads the rename popup open after Rename Layer sent while the confirm is open");
        var hdx = B.asks(["Cancel", "ActionButton_Click"]), tookX;
        try { tookX = await B.press(c1.cancel, "Escape", "the confirm's Cancel"); } finally { var gdx = hdx.stop(); }
        if (!tookX) throw new Error("Escape in the confirm was left to the browser");
        if (gdx.length !== 1 || gdx[0].command !== "Cancel" || gdx[0].id !== c1.obj.$id) throw new Error("Escape in the confirm sent " + gdx.length + " calls, not one Cancel on it");
        await confirmGone("Escape in the confirm", function (f) { if (!fTab(f, maskB)) return "reads the layer gone"; });
        heldBy = { el: tabButton("Base"), name: "the Base tab", command: "Delete Layer and Escape in the confirm" };
        keyboardBack("once the confirm has gone");

        var dm2 = await openMenu(maskB, "a second right press on the second layer's tab");
        await runItem(dm2.items, 5, "ShiftLayer_Delete_Click", maskArg(maskB), "a second Delete Layer");
        var c2 = await confirmShown("a second Delete Layer");
        c2.el.focus({ preventScroll: true });
        var he2 = B.asks(["Cancel", "ActionButton_Click"]), tookE;
        try { tookE = await B.press(c2.el, "Enter", "the confirm with no button holding the keyboard"); } finally { var ge2 = he2.stop(); }
        if (!tookE) throw new Error("Enter in the confirm was left to the browser");
        if (ge2.length !== 1 || ge2[0].command !== "Cancel" || ge2[0].id !== c2.obj.$id) throw new Error("Enter in the confirm sent " + ge2.length + " calls, not one Cancel on it");
        await confirmGone("Enter in the confirm", function (f) { if (!fTab(f, maskB)) return "reads the layer gone"; });
        heldBy = { el: tabButton("Base"), name: "the Base tab", command: "Delete Layer and Enter in the confirm" };
        keyboardBack("once the confirm has gone");

        var dm3 = await openMenu(maskB, "a third right press on the second layer's tab");
        await runItem(dm3.items, 5, "ShiftLayer_Delete_Click", maskArg(maskB), "a third Delete Layer");
        var c3 = await confirmShown("a third Delete Layer");
        var ha = B.asks(["Cancel", "ActionButton_Click"]);
        try { B.click(c3.act, "the confirm's action"); } finally { var ga = ha.stop(); }
        if (ga.length !== 1 || ga[0].command !== "ActionButton_Click" || ga[0].id !== c3.obj.$id) throw new Error("the confirm's action sent " + ga.length + " calls, not one ActionButton_Click on it");
        await confirmGone("the confirm's action", function (f) {
            if (fTab(f, maskB)) return "reads the layer still there";
            if (fTabs(f).length !== tabs2 - 1) return "reads " + fTabs(f).length + " layer tabs";
            if (f.get(pad.$id, "ActiveLayerMask") !== "Base") return "reads the slot on another layer";
        });
        await B.waitFor(function () { return !tabButton(maskB); }, 3000, "the deleted layer's tab to go");
        masks = masks.filter(function (m) { return m !== maskB; });
        noKeyboard("after the delete, which draws the tabs anew");
        record(3090, "Delete Layer on a layer's tab, with Base shown, sends ShiftLayer_Delete_Click with the tab's mask: the box opens PadForge's confirm as the pad's ConfirmDialog, " +
            "titled " + text(c1.obj.Title) + " with a line that names the layer, read on a fresh connection, and the page shows it with the box's words over the page, which it turns off, " +
            "Cancel holding the keyboard. Escape there sends Cancel, and so does Enter while no button holds the keyboard: the confirm closes with the layer kept, read on a fresh connection, " +
            "nothing left turned off and the keyboard back on the Base tab. While the confirm is open, Rename Layer sent past the page opens no popup, read on a fresh connection. " +
            "The action sends ActionButton_Click: the layer's tab goes and Base stays shown, read on a fresh connection, " +
            "and the tabs are drawn anew, so no control holds the keyboard");
        recordIn(CONFIRM, 19, "Cancel holds the keyboard as the confirm opens. Escape, and Enter while no button holds the keyboard, send Cancel on the pad's ConfirmDialog, " +
            "which closes it with nothing done, read on a fresh connection");
        recordIn(CONFIRM, 22, "The action, " + text(c3.obj.ActionButtonContent) + " in the danger look, sends ActionButton_Click on the pad's ConfirmDialog: the confirm closes and the layer is deleted, read on a fresh connection");

        // The window's Delete Layer (ShiftActivatorDialog.xaml 74): the
        // window closes and the confirm opens on the page, over nothing of
        // the window's, and Cancel keeps the layer.
        B.step("the window's Delete Layer");
        leftPress(tabButton("Base"), "the Base tab drawn anew");
        await leftPressHolds("Base", "the Base tab drawn anew");
        var dw = await openMenu(maskA, "a right press on the first layer's tab, for the window's Delete Layer");
        await runItem(dw.items, 0, "ShiftLayer_Configure_Click", maskArg(maskA), "Configure Activator for the window's Delete Layer");
        var ww = await windowOpened("Configure Activator for the window's Delete Layer");
        var hd = B.asks(["DeleteLayerButton_Click", "Cancel", "SaveButton_Click"]);
        try { B.click(ww.del, "the window's Delete Layer"); } finally { var gd = hd.stop(); }
        if (gd.length !== 1 || gd[0].command !== "DeleteLayerButton_Click" || gd[0].id !== ww.obj.$id) throw new Error("the window's Delete Layer sent " + gd.length + " calls, not one DeleteLayerButton_Click on the window");
        var c4 = await confirmShown("the window's Delete Layer");
        if (c4.obj.Subtitle.indexOf(NAMES[2]) < 0) throw new Error("the confirm's line does not name the first layer");
        await boxReads("after the window's Delete Layer", function (f) {
            if (fWin(f)) return "reads the window open";
            if (!fDeref(f, f.get(pad.$id, "ConfirmDialog"))) return "reads no confirm";
        });
        var hcc = B.asks(["Cancel", "ActionButton_Click"]);
        try { B.click(c4.cancel, "the confirm's Cancel"); } finally { var gcc = hcc.stop(); }
        if (gcc.length !== 1 || gcc[0].command !== "Cancel" || gcc[0].id !== c4.obj.$id) throw new Error("the confirm's Cancel sent " + gcc.length + " calls, not one Cancel on it");
        await confirmGone("the confirm's Cancel", function (f) { if (!fTab(f, maskA)) return "reads the first layer gone"; });
        heldBy = { el: tabButton("Base"), name: "the Base tab", command: "the window's Delete Layer and the confirm's Cancel" };
        keyboardBack("once the confirm has gone");

        // The window's Delete Layer on the shown layer, answered with the
        // action: the slot shows Base after the delete (3966), and the grid
        // reads Base's rows again, where the first row's NoInherit is off.
        B.step("the shown layer's delete");
        leftPress(tabButton(maskA), "the first layer's tab");
        await B.waitFor(function () { return now().ActiveLayerMask === maskA && rowNow().NoInherit === true; }, 8000, "the first layer shown with its first grid row's NoInherit on");
        await leftPressHolds(maskA, "the first layer's tab");
        var dsm = await openMenu(maskA, "a right press on the shown layer's tab, for its delete");
        await runItem(dsm.items, 0, "ShiftLayer_Configure_Click", maskArg(maskA), "Configure Activator on the shown layer's tab");
        var dsw = await windowOpened("Configure Activator on the shown layer's tab");
        var hds = B.asks(["DeleteLayerButton_Click", "Cancel", "SaveButton_Click"]);
        try { B.click(dsw.del, "the window's Delete Layer on the shown layer"); } finally { var gds = hds.stop(); }
        if (gds.length !== 1 || gds[0].command !== "DeleteLayerButton_Click" || gds[0].id !== dsw.obj.$id) throw new Error("the window's Delete Layer on the shown layer sent " + gds.length + " calls, not one DeleteLayerButton_Click on the window");
        var c5 = await confirmShown("the window's Delete Layer on the shown layer");
        var hcs = B.asks(["Cancel", "ActionButton_Click"]);
        try { B.click(c5.act, "the confirm's action on the shown layer"); } finally { var gas = hcs.stop(); }
        if (gas.length !== 1 || gas[0].command !== "ActionButton_Click" || gas[0].id !== c5.obj.$id) throw new Error("the confirm's action on the shown layer sent " + gas.length + " calls, not one ActionButton_Click on it");
        await confirmGone("the confirm's action on the shown layer", function (f) {
            if (fTab(f, maskA)) return "reads the shown layer still there";
            if (fTabs(f).length !== tabs2 - 2) return "reads " + fTabs(f).length + " layer tabs";
            if (f.get(pad.$id, "ActiveLayerMask") !== "Base") return "reads the slot on another layer";
            if (!f.obj(row) || f.obj(row).NoInherit !== false) return "reads the first grid row's NoInherit other than Base's false";
        });
        await B.waitFor(function () { return !tabButton(maskA) && now().ActiveLayerMask === "Base" && rowNow().NoInherit === false; }, 3000, "the shown layer's tab to go and the grid to read Base");
        masks = masks.filter(function (m) { return m !== maskA; });
        noKeyboard("after the shown layer's delete, which draws the tabs anew");
        recordIn(WIN, 74, "Delete Layer in the window of a saved layer sends DeleteLayerButton_Click: the window closes and the box opens PadForge's confirm, " +
            "its line naming the layer, read on a fresh connection, and the page shows the confirm once the window has gone, with the page under it turned off. " +
            "The confirm's Cancel keeps the layer, read on a fresh connection, and the keyboard goes back to the Base tab, which held it before the menu. " +
            "With the layer shown, Delete Layer and the confirm's action delete it: the slot shows Base and the grid's first row reads Base's NoInherit false where the layer's read true, " +
            "read on a fresh connection, and the tabs are drawn anew, so no control holds the keyboard");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            var mp = menuPopup();
            if (mp) {
                await B.press(mp.querySelector(".kit-menu"), "Escape", "the open menu");
                await B.waitFor(function () { return !menuPopup(); }, 2000, "the open menu to close");
                out.notes.push("clean-up: an open menu was closed");
            }
            if (pad && M.byId(pad.$id)) {
                var c0 = confirmOpen();
                if (c0) {
                    M.invoke(c0, "Cancel");
                    await B.waitFor(function () { return !now().ConfirmDialog; }, 5000, "the confirm's clean-up");
                    out.notes.push("clean-up: an open confirm was canceled");
                }
                var p0 = popNow();
                if (p0 && p0.IsOpen === true) {
                    M.invoke(now(), "RenameLayerCancel_Click");
                    await B.waitFor(function () { var p = popNow(); return !p || p.IsOpen !== true; }, 8000, "the open rename popup to close");
                    out.notes.push("clean-up: an open rename popup was canceled");
                }
                var w0 = now().ShiftDialog;
                if (w0 && typeof w0 === "object") {
                    M.invoke(M.byId(w0.$id), "Cancel");
                    await B.waitFor(function () { return !now().ShiftDialog; }, 8000, "the window's clean-up");
                    out.notes.push("clean-up: an open Shift Layer window was canceled");
                }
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
                        many(fTabs(fl).length, "layer tab", "layer tabs") + ", " + tabs0 + " at the start");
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
