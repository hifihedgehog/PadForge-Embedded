// Checks a menu cell's Choose Icon (Views/PadPage.xaml 16979) and the icon
// picker it opens (Views/IconPicker.xaml) on a box. The run makes slot 1
// as Add a Controller's Xbox tile does when the box lists no slot
// (MainWindow.xaml.cs 6264-6281 at bb59658c8), adds a menu with New Menu and opens its
// first cell. Choose Icon then opens the picker, which the box holds as
// the pad's IconPicker (PadPage.xaml.cs 3209-3216). The run drives each
// part of the picker and reads each change back on a fresh connection: the
// tabs, a category, an emoji, Clear and Escape, with a press outside the
// picker in the notes. A pick, Clear or Escape closes the picker and gives
// the keyboard back to Choose Icon (IconPicker.xaml.cs 289-303). With no
// icon package on the box the Images tab shows its no-packages line, and its
// tiles and Browse Files are icon-pictures.js's. While the cell has an
// emoji, Icon Size (16985-17003) shows, and its slider and reset set the
// cell's IconScalePercent. Last, the Icon row's reset (16983) puts a
// picked emoji back to no icon. At the end the run closes any picker left
// open and removes the menu, and the slot if it made it, whatever happened
// before. The notes name no slot or device: they give counts and indexes
// only.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var PAGE = "Views/PadPage.xaml", PICKER = "Views/IconPicker.xaml";
    var out = B.result(PAGE);
    var slot = args.slot || 1;
    var pad = null, made = false, baseline = 0, menu = null, cell = null, choose = null, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function menuIds(p) { return list(p && p.Menus).map(idOf); }
    function m() { return M.byId(menu); }
    function c() { return M.byId(cell); }
    function cellIds() { return list(m().Cells).map(idOf); }
    function picked() { return idOf(m().SelectedCell); }
    function pk() { return deref(now().IconPicker) || null; }

    function q(sel) { return document.querySelector(sel); }
    function macrosSwitch() { return q(".macros-list-card > .macros-list-head > .macros-list-switch"); }
    function newMenu() { return q(".macros-list-rule .macros-list-add"); }
    function part() { return document.querySelectorAll(".macros-editor-card > .macros-part")[1]; }
    function cells() { var p = part(); return p && p.querySelector(".menus-cells"); }
    function items() { var x = cells(); return x ? Array.prototype.slice.call(x.querySelectorAll(".macro-actions-list > .macro-actions-step")) : []; }
    function fields() { var x = cells(); return x && x.querySelector(".macro-actions-step.picked > .macro-actions-fields"); }
    function box() { return q(".icon-picker-layer > .icon-picker"); }
    function tabs() { var b = box(); return b ? b.querySelectorAll(".icon-picker-tabs > .segment") : []; }
    function rowOf(node) { return node.closest(".row-option-line"); }

    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }
    // The picker a fresh connection reads on the pad, or null.
    function pickerOn(f) {
        var v = f.get(pad.$id, "IconPicker");
        return v && typeof v === "object" ? (v.$ref !== undefined ? f.obj(v.$ref) : v) : null;
    }
    function record(file, line, check) { out.records.push({ file: file, line: line, check: check }); }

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

    // Choose Icon: the pad's IconPicker goes from null to a picker on the
    // page's model, and the picker shows on its layer.
    async function open(what) {
        if (pk()) throw new Error("a picker is open before " + what);
        B.click(choose, what);
        await B.waitFor(function () { return !!pk(); }, 8000, "the pad's IconPicker on the page's model after " + what);
        return B.waitFor(function () { var b = box(); return shown(b) && tabs().length === 2 && b; }, 5000, "the picker to show after " + what);
    }
    // A close: the pad's IconPicker back to null, read on a fresh
    // connection, and the picker's layer gone after its fade.
    async function closed(what) {
        await B.waitFor(function () { return !pk(); }, 8000, "the pad's IconPicker null on the page's model after " + what);
        await B.waitFor(function () { return !q(".icon-picker-layer"); }, 3000, "the picker's layer to go after " + what);
        await boxReads("after " + what, function (f) { if (pickerOn(f)) return "still reads a picker on the pad"; });
    }
    // A press in the picker: act sends one command on the open picker,
    // with an argument argOk takes, heard as the page sends it.
    function sends(command, argOk, what, act) {
        var id = idOf(now().IconPicker);
        var h = B.asks([command]);
        try { act(); } finally { var g = h.stop(); }
        if (g.length !== 1 || g[0].id !== id || !argOk(g[0].arg)) throw new Error(what + " sent " + g.length + " " + command + " calls, not one on the picker with its argument");
    }
    function noArg(a) { return a === undefined; }
    function focusBack(what) {
        if (document.activeElement !== choose) throw new Error("the keyboard did not go back to Choose Icon after " + what);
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
        if (pk()) throw new Error("the pad holds an open picker before the run");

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
        await B.waitFor(function () { return shown(cells()) && items().length === cellIds().length && items().length > 0; }, 8000, "the Cells block");

        B.step("the first cell");
        cell = cellIds()[0];
        if (picked() !== cell) await pressItem(items()[0].querySelector(".menus-cell-name"), "cell 1's head");
        await B.waitFor(function () { return picked() === cell && fields() && items()[0].contains(fields()); }, 8000, "cell 1's fields");
        var iconWas = c().IconName;
        out.notes.push("the new menu has " + cellIds().length + " cells, and the first cell's IconName is " + text(iconWas));

        // Choose Icon (16979) opens the picker under it, the Emoji tab open
        // and holding the keyboard (IconPicker.xaml.cs 221-235).
        B.step("Choose Icon");
        choose = await B.waitFor(function () { var f = fields(), b = f && f.querySelector(".menus-cell-choose"); return shown(b) && b; }, 5000, "Choose Icon");
        var heard = B.asks(["MenuCellChooseIcon_Click"]);
        var pbox = await open("Choose Icon");
        var got = heard.stop();
        if (got.length !== 1 || got[0].id !== cell || got[0].arg !== undefined) throw new Error("Choose Icon sent " + got.length + " MenuCellChooseIcon_Click calls, not one on the cell with no argument");
        await boxReads("after Choose Icon", function (f) {
            var p = pickerOn(f);
            if (!p) return "reads no picker on the pad";
            if (p.EmojiTabButtonIsChecked !== true || p.EmojiPanelVisible !== true) return "reads the Emoji tab closed";
        });
        if (document.activeElement !== tabs()[0]) throw new Error("the Emoji tab does not hold the keyboard");
        var a = choose.getBoundingClientRect(), r = pbox.getBoundingClientRect();
        // Its left edge is the button's, unless the window's right edge
        // nudged it in (Popup.cs 1999-2217).
        var leftOk = Math.abs(r.left - a.left) <= 1 || Math.abs(r.right - document.documentElement.clientWidth) <= 1;
        if (!leftOk || (Math.abs(r.top - a.bottom) > 1 && Math.abs(r.bottom - a.top) > 1)) throw new Error("the picker does not stand under or over Choose Icon");
        record(PAGE, 16979, "Choose Icon on the open cell sends MenuCellChooseIcon_Click, and the pad's IconPicker goes from null to a picker on the Emoji tab, read on a fresh connection. " +
            "The picker stands " + (Math.abs(r.top - a.bottom) <= 1 ? "under" : "over") + " the button with the Emoji tab holding the keyboard");

        // The Images tab (79): its panel and the no-packages line (140).
        B.step("the Images tab");
        sends("ImagesTab_Checked", noArg, "the Images tab", function () { B.click(tabs()[1], "the Images tab"); });
        await B.waitFor(function () { var p = pk(); return p && p.ImagesTabButtonIsChecked === true && p.ImagesPanelVisible === true && p.EmojiPanelVisible !== true; }, 8000, "the Images tab on the page's model");
        await boxReads("after the Images tab", function (f) {
            var p = pickerOn(f);
            if (!p || p.ImagesTabButtonIsChecked !== true || p.ImagesPanelVisible !== true || p.EmojiPanelVisible === true) return "reads the Images tab closed";
        });
        var images = box().querySelector(".icon-picker-images"), emojiPanel = box().querySelector(".icon-picker-emoji");
        if (!shown(images) || shown(emojiPanel)) throw new Error("the page shows the Emoji panel on the Images tab");
        record(PICKER, 79, "the Images tab sends ImagesTab_Checked: ImagesTabButtonIsChecked and ImagesPanelVisible true and EmojiPanelVisible false, read on a fresh connection, and the page shows the Images panel alone");
        var groups = list(pk().PackageGroupsItems).length;
        out.notes.push("the box lists " + groups + " icon packages");
        var none = box().querySelector(".icon-picker-none");
        var f1 = await B.fresh(), p1 = pickerOn(f1);
        if (p1.NoPackagesTextVisible === true) {
            if (!shown(none)) throw new Error("the no-packages line does not show while NoPackagesTextVisible holds");
            record(PICKER, 140, "with " + groups + " packages listed, NoPackagesTextVisible reads true on a fresh connection and the Images tab shows " + text(none.textContent));
        } else {
            if (shown(none)) throw new Error("the no-packages line shows while NoPackagesTextVisible is false");
            out.skipped.push({ line: 140, why: "IconPicker.xaml: the box lists " + groups + " packages, so the no-packages line does not show" });
        }

        // The Emoji tab (76), back from Images.
        B.step("the Emoji tab");
        sends("EmojiTab_Checked", noArg, "the Emoji tab", function () { B.click(tabs()[0], "the Emoji tab"); });
        await B.waitFor(function () { var p = pk(); return p && p.EmojiTabButtonIsChecked === true && p.EmojiPanelVisible === true && p.ImagesPanelVisible !== true; }, 8000, "the Emoji tab on the page's model");
        await boxReads("after the Emoji tab", function (f) {
            var p = pickerOn(f);
            if (!p || p.EmojiTabButtonIsChecked !== true || p.EmojiPanelVisible !== true || p.ImagesPanelVisible === true) return "reads the Emoji tab closed";
        });
        if (!shown(box().querySelector(".icon-picker-emoji")) || shown(box().querySelector(".icon-picker-images"))) throw new Error("the page shows the Images panel on the Emoji tab");
        record(PICKER, 76, "the Emoji tab, back from Images, sends EmojiTab_Checked: EmojiTabButtonIsChecked and EmojiPanelVisible true and ImagesPanelVisible false, read on a fresh connection, and the page shows the Emoji panel alone");

        // A category (101): the bar's second, or any the picker does not
        // show, by its place in the bar.
        B.step("a category");
        var choices = list(pk().EmojiCategoryBarItems).map(deref);
        var shownWas = pk().ShownCategoryName;
        var at = -1;
        choices.forEach(function (ch, i) { var cat = ch && deref(ch.Category); if (at < 0 && cat && cat.Name !== shownWas) at = i; });
        if (at < 0) throw new Error("the bar holds no category the picker does not show");
        var target = deref(choices[at].Category).Name;
        var catButtons = box().querySelectorAll(".icon-picker-categories > .icon-picker-category");
        if (catButtons.length !== choices.length) throw new Error("the bar shows " + catButtons.length + " categories, not " + choices.length);
        var gridWas = list(pk().EmojiGridItems).length;
        sends("EmojiCategory_Checked", function (a) { return !!a && a.index === at; }, "category " + (at + 1), function () { B.click(catButtons[at], "category " + (at + 1)); });
        await B.waitFor(function () { var p = pk(); return p && p.ShownCategoryName === target; }, 8000, "ShownCategoryName on the page's model");
        await boxReads("after category " + (at + 1), function (f) { var p = pickerOn(f); if (!p || p.ShownCategoryName !== target) return "reads ShownCategoryName " + text(p && p.ShownCategoryName); });
        await B.waitFor(function () { var b = box().querySelectorAll(".icon-picker-categories > .icon-picker-category")[at]; return b && b.getAttribute("aria-checked") === "true"; }, 3000, "the category to show checked");
        var tiles = function () { return box().querySelectorAll(".icon-picker-emoji .icon-picker-grid > .icon-picker-tile"); };
        await B.waitFor(function () { return tiles().length === list(pk().EmojiGridItems).length && tiles().length > 0; }, 5000, "the category's emoji to show");
        record(PICKER, 101, "category " + (at + 1) + " of " + choices.length + " sends EmojiCategory_Checked with its index: ShownCategoryName goes to that category's Name, read on a fresh connection, " +
            "and the grid shows its " + tiles().length + " emoji, " + gridWas + " before");

        // An emoji (121): a pick sets the cell's IconName and closes the
        // picker, and the Icon row shows the emoji (16965-16969).
        B.step("an emoji");
        var all = Array.prototype.slice.call(tiles());
        var tile = all.filter(function (t) { return t.getAttribute("aria-label") && t.getAttribute("aria-label") !== iconWas; })[0];
        if (!tile) throw new Error("the grid holds no emoji the run can pick");
        var glyph = tile.getAttribute("aria-label");
        sends("Emoji_Click", function (a) { return !!a && a.glyph === glyph; }, "emoji " + (all.indexOf(tile) + 1), function () { B.click(tile, "emoji " + (all.indexOf(tile) + 1)); });
        await B.waitFor(function () { return c().IconName === glyph; }, 8000, "IconName on the page's model");
        await closed("the emoji");
        await boxReads("after the emoji", function (f) {
            if (f.get(cell, "IconName") !== glyph) return "reads IconName other than the emoji";
            if (f.get(cell, "IsGlyphIcon") !== true || f.get(cell, "HasIcon") !== true) return "reads IsGlyphIcon " + text(f.get(cell, "IsGlyphIcon")) + " and HasIcon " + text(f.get(cell, "HasIcon"));
        });
        focusBack("the emoji");
        var face = rowOf(choose).querySelector(".menus-cell-emoji");
        await B.waitFor(function () { return shown(face) && face.textContent === glyph && !shown(rowOf(choose).querySelector(".menus-cell-none")); }, 3000, "the Icon row to show the emoji");
        record(PICKER, 121, "emoji " + (all.indexOf(tile) + 1) + " of " + all.length + " sends Emoji_Click with its glyph: the cell's IconName " + text(iconWas) + " to that glyph, IsGlyphIcon and HasIcon true, " +
            "and the pad's IconPicker back to null, read on a fresh connection. The keyboard goes back to Choose Icon and the Icon row shows the emoji in place of No Icon");

        // Icon Size (16985-17003): the row shows with the icon, its slider
        // writes IconScalePercent, its percent follows, and its reset puts
        // 100 back.
        B.step("Icon Size");
        function sizeSlider() { var f = fields(); return f && f.querySelector("input.menus-icon-scale"); }
        function percent() { var s = sizeSlider(); return s ? rowOf(s).querySelector(".menus-icon-percent").textContent : ""; }
        var size = await B.waitFor(function () { var s = sizeSlider(); return shown(s) && s; }, 5000, "Icon Size to show with the emoji");
        if (c().IconScalePercent !== 100 || +size.value !== 100 || percent() !== "100%") throw new Error("Icon Size does not show the cell's 100%");
        if (size.min !== "25" || size.max !== "200") throw new Error("Icon Size goes from " + size.min + " to " + size.max);
        await B.slide(size, 150, "the Icon Size slider");
        await B.waitFor(function () { return c().IconScalePercent === 150; }, 8000, "IconScalePercent 150 on the page's model");
        await boxReads("after the Icon Size slider", function (f) { if (f.get(cell, "IconScalePercent") !== 150) return "reads IconScalePercent " + text(f.get(cell, "IconScalePercent")); });
        await B.waitFor(function () { return percent() === "150%"; }, 3000, "the percent to show 150%");
        record(PAGE, 16991, "Icon Size shows while the cell has an icon, from 25 to 200: the slider moved to 150 writes IconScalePercent 100 to 150, read on a fresh connection, and the percent beside it shows 150%");
        B.click(rowOf(size).querySelector(":scope > .row-option-reset .quiet-reset"), "Icon Size's reset");
        await B.waitFor(function () { return c().IconScalePercent === 100; }, 8000, "IconScalePercent back on the page's model");
        await boxReads("after Icon Size's reset", function (f) { if (f.get(cell, "IconScalePercent") !== 100) return "reads IconScalePercent " + text(f.get(cell, "IconScalePercent")); });
        await B.waitFor(function () { return +sizeSlider().value === 100 && percent() === "100%"; }, 3000, "the slider and its percent back at 100");
        record(PAGE, 17002, "Icon Size's reset puts IconScalePercent from 150 back to 100, read on a fresh connection, and the slider and the percent follow");
        await B.slide(sizeSlider(), 60, "the Icon Size slider");
        await B.waitFor(function () { return c().IconScalePercent === 60; }, 8000, "IconScalePercent 60 on the page's model");

        // Clear (184): the cell's IconName back to none, and its size to 100.
        B.step("Clear");
        await open("Choose Icon, a second time");
        var clear = box().querySelector(".icon-picker-foot > .icon-picker-clear");
        var clearWords = pk().ClearButtonContent;
        if (!shown(clear) || clear.textContent !== clearWords) throw new Error("Clear does not show ClearButtonContent");
        sends("Clear_Click", noArg, "Clear", function () { B.click(clear, "Clear"); });
        await B.waitFor(function () { return c().IconName === ""; }, 8000, "IconName \"\" on the page's model");
        await closed("Clear");
        await boxReads("after Clear", function (f) { if (f.get(cell, "IconName") !== "" || f.get(cell, "HasIcon") !== false) return "reads IconName " + text(f.get(cell, "IconName")) + " and HasIcon " + text(f.get(cell, "HasIcon")); });
        focusBack("Clear");
        await B.waitFor(function () { return c().IconScalePercent === 100 && !shown(sizeSlider()); }, 5000, "Icon Size back at 100 and gone with the icon");
        record(PICKER, 184, "Clear, its face " + text(clearWords) + " from ClearButtonContent, sends Clear_Click: the cell's IconName from the emoji to \"\", HasIcon false, and the pad's IconPicker back to null, " +
            "read on a fresh connection. The keyboard goes back to Choose Icon, and Icon Size goes back to 100 and off the page");

        // Escape (the picker's PreviewKeyDown, 8, and IconPicker.xaml.cs
        // 259-264): closes the picker and changes nothing.
        B.step("Escape");
        await open("Choose Icon, a third time");
        var held = B.asks(["Picker_PreviewKeyDown"]);
        if (!await B.press(tabs()[0], "Escape", "the Emoji tab")) throw new Error("Escape was left to the browser");
        var esc = held.stop();
        if (esc.length !== 1 || !esc[0].arg || esc[0].arg.key !== "Escape") throw new Error("Escape sent " + esc.length + " Picker_PreviewKeyDown calls, not one with the key");
        await closed("Escape");
        await boxReads("after Escape", function (f) { if (f.get(cell, "IconName") !== "") return "reads IconName " + text(f.get(cell, "IconName")); });
        focusBack("Escape");
        record(PICKER, 1, "Escape in the picker sends Picker_PreviewKeyDown with the key: the pad's IconPicker back to null and the cell's IconName still \"\", read on a fresh connection. " +
            "The keyboard goes back to Choose Icon");

        // A press outside the picker sends Dismiss, which closes it and
        // leaves the focus where it was. It is no unit of the picker's, so
        // it goes in the notes.
        B.step("a press outside");
        await open("Choose Icon, a fourth time");
        var gone = B.asks(["Dismiss"]);
        var pb = box().getBoundingClientRect();
        var px = pb.left > 40 ? 20 : Math.min(innerWidth - 20, pb.right + 20), py = 20;
        var hit = document.elementFromPoint(px, py);
        if (!hit || box().contains(hit)) throw new Error("no point outside the picker");
        var po = { bubbles: true, cancelable: true, composed: true, clientX: px, clientY: py, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true };
        hit.dispatchEvent(new PointerEvent("pointerdown", Object.assign({ buttons: 1 }, po)));
        hit.dispatchEvent(new PointerEvent("pointerup", Object.assign({ buttons: 0 }, po)));
        hit.dispatchEvent(new MouseEvent("click", Object.assign({ buttons: 0 }, po)));
        var dis = gone.stop();
        if (dis.length !== 1) throw new Error("the press outside sent " + dis.length + " Dismiss calls, not one");
        await closed("the press outside");
        await boxReads("after the press outside", function (f) { if (f.get(cell, "IconName") !== "") return "reads IconName " + text(f.get(cell, "IconName")); });
        out.notes.push("a press outside the picker sends Dismiss, and the pad's IconPicker goes back to null with IconName unchanged, read on a fresh connection");

        // The Icon row's reset (16983): an emoji picked again, then the
        // reset puts IconName back.
        B.step("the Icon row's reset");
        await open("Choose Icon, a fifth time");
        var again = Array.prototype.slice.call(tiles()).filter(function (t) { return t.getAttribute("aria-label"); })[0];
        var glyph2 = again.getAttribute("aria-label");
        B.click(again, "the first emoji");
        await B.waitFor(function () { return c().IconName === glyph2; }, 8000, "IconName on the page's model");
        await closed("the first emoji");
        var reset = rowOf(choose).querySelector(":scope > .row-option-reset .quiet-reset");
        B.click(reset, "the Icon row's reset");
        await B.waitFor(function () { return c().IconName === iconWas; }, 8000, "IconName back on the page's model");
        await boxReads("after the Icon row's reset", function (f) { if (f.get(cell, "IconName") !== iconWas) return "reads IconName " + text(f.get(cell, "IconName")); });
        record(PAGE, 16983, "the Icon row's reset puts the cell's IconName from a picked emoji back to " + text(iconWas) + ", read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (pad && M.byId(pad.$id)) {
                var left = pk();
                if (left) {
                    M.invoke(left, "Dismiss");
                    await B.waitFor(function () { return !pk(); }, 8000, "the open picker to close");
                    out.notes.push("clean-up: a picker left open was dismissed");
                }
            }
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
