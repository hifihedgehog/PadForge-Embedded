// Checks the menu editor's Opens block (Views/PadPage.xaml 16511-16887)
// on a box. The run makes slot 1 as Add a Controller's Xbox tile does
// when the box lists no slot (MainWindow.xaml.cs 6264-6281), adds a menu
// with New Menu, drives each control of the block, and reads each write
// back on a fresh connection. At the end it removes the menu, and the
// slot if it made it, whatever happened before. The notes name no slot
// or device: they give counts and indexes only.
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

    function q(sel) { return document.querySelector(sel); }
    function macrosSwitch() { return q(".macros-list-card > .macros-list-head > .macros-list-switch"); }
    function newMenu() { return q(".macros-list-rule .macros-list-add"); }
    function block() { var p = document.querySelectorAll(".macros-editor-card > .macros-part")[1]; return p && p.querySelector(".menus-opens"); }

    // A picker of the block by its name for a screen reader, which is its
    // row's label (pages/pad-macros.js, menuOpens).
    function picker(label) { var b = block(); return b && b.querySelector('select[aria-label="' + label + '"]'); }
    function rowOf(node) { return node.closest(".row-option-line"); }
    function resetOf(node) { return rowOf(node).querySelector(":scope > .row-option-reset .quiet-reset"); }

    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }

    // The host on a fresh connection: SelectedHost, inline or by $ref.
    function hostOf(f) {
        var h = f.get(menu, "SelectedHost");
        return h && h.$ref !== undefined ? f.obj(h.$ref) : h;
    }

    async function waitShown(label, what) {
        return B.waitFor(function () { var s = picker(label); return s && shown(s.boxCombo && s.boxCombo.box) && s; }, 8000, what);
    }

    // Picks the item of a picker whose list item match takes, the items
    // being the picker's list on the page's model, each option's value its
    // item's place there (pages/pad-macro-actions.js, picker).
    async function pickItem(label, items, match, what) {
        var s = await waitShown(label, what + " to show");
        return B.comboPick(s, function (o) { var it = items[Number(o.value)]; return !!it && match(it); }, what);
    }

    // A setting picker: picks the item whose Value is value, by its Label,
    // since the list leaves out what the box has no use for
    // and its places then differ from the box's list. Then reads member on
    // the box.
    async function pickSetting(label, listName, member, value, line) {
        var before = m()[member];
        var target = list(m()[listName]).filter(function (it) { return it && typeof it === "object" && it.Value === value; })[0];
        if (!target) throw new Error(listName + " holds no Value " + value);
        var s = await waitShown(label, label + " to show");
        var words = await B.comboPick(s, function (o) { return o.textContent === target.Label; }, label);
        await B.waitFor(function () { return m()[member] === value; }, 8000, member + " on the page's model");
        await boxReads("after " + label, function (f) { if (f.get(menu, member) !== value) return "reads " + member + " " + text(f.get(menu, member)); });
        out.records.push({ line: line, check: label + " picks " + text(words) + ": " + member + " " + text(before) + " to " + text(value) + ", read on a fresh connection" });
        return before;
    }

    // A reset that puts member back to was.
    async function resetTo(button, obj, member, was, line, what) {
        B.click(button, what);
        await B.waitFor(function () { return M.byId(obj)[member] === was; }, 8000, member + " back on the page's model");
        await boxReads("after " + what, function (f) { if (f.get(obj, member) !== was) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: what + " puts " + member + " back to " + text(was) + ", read on a fresh connection" });
    }

    // An input picker over a view of the menu's or of its opener's row:
    // picks the first item match takes and reads the written value back.
    async function pickInput(label, obj, view, member, valueOf, match, line) {
        var items = list(M.byId(obj)[view]).filter(function (it) { return it && typeof it === "object"; });
        if (!items.length) throw new Error(view + " is empty");
        var target = items.filter(match)[0];
        if (!target) throw new Error(view + " holds no item the run can pick");
        var value = valueOf(target), before = M.byId(obj)[member];
        await pickItem(label, items, function (it) { return it === target; }, label);
        await B.waitFor(function () { return M.byId(obj)[member] === value; }, 8000, member + " on the page's model");
        await boxReads("after " + label, function (f) { if (f.get(obj, member) !== value) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: label + " picks item " + items.indexOf(target) + " of " + items.length + " in " + view + ": " + member + " " + text(before) + " to the item's value, read on a fresh connection" });
        return before;
    }

    // A switch of the block by its name, then its reset.
    async function switchUnit(words, member, line, resetLine) {
        var input = block().querySelector('.switch-check-box input[aria-label="' + words + '"]');
        if (!shown(input.parentNode)) throw new Error(words + " does not show");
        var was = m()[member];
        B.click(input, words);
        await B.waitFor(function () { return m()[member] === !was; }, 8000, member + " on the page's model");
        await boxReads("after " + words, function (f) { if (f.get(menu, member) !== !was) return "reads " + member + " " + text(f.get(menu, member)); });
        out.records.push({ line: line, check: words + " " + text(was) + " to " + text(!was) + ", read on a fresh connection" });
        await resetTo(resetOf(input), menu, member, was, resetLine, words + "'s reset");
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

        // The section, then the macros' switch, which puts the box in the
        // section, as clicks/menus.js does, and New Menu.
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
        await B.waitFor(function () { return shown(block()); }, 8000, "the Opens block");

        // Style (16532-16537): the list leaves out the Keyboard style, then
        // Touch Grid and Hotbar.
        B.step("Style");
        var style = await waitShown("Style", "Style to show");
        var styleWords = Array.prototype.map.call(style.options, function (o) { return o.textContent; });
        var kinds = list(m().KindOptions).filter(function (it) { return it && typeof it === "object"; });
        if (kinds.length !== 4 || styleWords.length !== 3 || styleWords.indexOf("Keyboard") >= 0) throw new Error("Style lists " + styleWords.length + " of the box's " + kinds.length + " styles");
        out.notes.push("Style lists 3 of the box's 4 styles, less the Keyboard style");
        var kindWas = await pickSetting("Style", "KindOptions", "KindIndex", 1, 16532);
        await pickSetting("Style", "KindOptions", "KindIndex", 3, 16532);
        await B.waitFor(function () { return m().IsHotbar === true; }, 8000, "IsHotbar");

        // The Hotbar's switches (16856-16873) and controls (16733-16855).
        B.step("the Hotbar");
        await switchUnit("Wrap Around", "HotbarWrap", 16858, 16860);
        await switchUnit("Hide After Firing", "HotbarDismissOnFire", 16864, 16866);
        await switchUnit("Re-Center Each Time", "HotbarRecenter", 16870, 16872);
        var button = function (it) { return /Button/.test(it.Descriptor || ""); };
        var desc = function (it) { return it.Descriptor; };
        var hb = [["Previous", "HotbarPrevious", 16784, 16802], ["Next", "HotbarNext", 16810, 16828], ["Fire", "HotbarFire", 16836, 16854]];
        for (var i = 0; i < hb.length; i++) {
            var was = await pickInput(hb[i][0], menu, hb[i][1] + "ChoicesView", hb[i][1] + "Selected", desc, button, hb[i][2]);
            await resetTo(resetOf(picker(hb[i][0])), menu, hb[i][1] + "Selected", was, hb[i][3], hb[i][0] + "'s reset");
        }
        var key = function (it) { return it.Key; };
        var showWas = await pickInput("Show or Hide", rowId(), "ChoicesView", "SelectedKey", key,
            function (it) { return /Button/.test(it.Input && it.Input.Descriptor || ""); }, 16748);
        await resetTo(resetOf(picker("Show or Hide")), rowId(), "SelectedKey", showWas, 16776, "Show or Hide's reset");

        // Style's reset (16538).
        await resetTo(resetOf(picker("Style")), menu, "KindIndex", kindWas, 16538, "Style's reset");
        await B.waitFor(function () { return m().IsHotbar === false && m().ShowsOpensWithRow === true; }, 8000, "the Radial Ring's rows");

        // Opens With (16575-16583) on a trigger, whose press point shows
        // (16369-16387), then Opens On (16612-16623) and its hold time
        // (16628-16631).
        B.step("Opens With");
        var trigger = function (it) { return /Trigger/.test(it.Input && it.Input.Descriptor || "") && !/^I?H/.test(it.Input.Descriptor); };
        var openWas = await pickInput("Opens With", rowId(), "ChoicesView", "SelectedKey", key, trigger, 16575);
        await B.waitFor(function () { return M.byId(rowId()).ShowsThreshold === true; }, 8000, "ShowsThreshold");
        var thr = await B.waitFor(function () {
            var t = rowOf(picker("Opens With")).querySelector(".menus-threshold");
            return shown(t) && t;
        }, 5000, "the press point to show");
        var pctWas = M.byId(rowId()).ThresholdPercent, pct = pctWas === 70 ? 60 : 70;
        // The slider (16376) moves in whole steps from 1 to 99, its ticks
        // of 1 snapping it (DzSlider, 51-58).
        var thrSlider = thr.querySelector("input.ui-slider");
        var slid = pctWas === 40 ? 30 : 40;
        await B.slide(thrSlider, slid, "the press point's slider");
        await B.waitFor(function () { return M.byId(rowId()).ThresholdPercent === slid; }, 8000, "ThresholdPercent " + slid + " on the page's model");
        await boxReads("after the press point's slider", function (f) { if (f.get(rowId(), "ThresholdPercent") !== slid) return "reads ThresholdPercent " + text(f.get(rowId(), "ThresholdPercent")); });
        out.records.push({ line: 16376, check: "the press point's slider moved to " + slid + " writes ThresholdPercent " + pctWas + " to " + slid + ", read on a fresh connection" });
        await B.typeThenLeave(thr.querySelector("input.dz-value-edit"), String(pct), "the press point's box");
        await B.waitFor(function () { return M.byId(rowId()).ThresholdPercent === pct; }, 8000, "ThresholdPercent on the page's model");
        await boxReads("after the press point", function (f) { if (f.get(rowId(), "ThresholdPercent") !== pct) return "reads ThresholdPercent " + text(f.get(rowId(), "ThresholdPercent")); });
        await B.waitFor(function () { return +thrSlider.value === pct; }, 3000, "the slider to show " + pct);
        out.records.push({ line: 16380, check: "the press point's box ThresholdPercent " + slid + " to " + pct + " when it loses the focus, read on a fresh connection, and the slider shows " + pct });
        await resetTo(thr.querySelector(".quiet-reset"), rowId(), "ThresholdPercent", pctWas, 16384, "the press point's reset");

        B.step("Opens On");
        await B.waitFor(function () { return m().ShowsOpensOnRow === true; }, 8000, "ShowsOpensOnRow");
        var pressWas = await pickSetting("Opens On", "OpenPressOptions", "OpenPressIndex", 1, 16612);
        var msBox = await B.waitFor(function () { var b = block().querySelector(".menus-ms"); return shown(b) && b.querySelector("input"); }, 8000, "the hold time to show");
        var msWas = m().OpenPressMs, ms = msWas === 650 ? 700 : 650;
        await B.typeThenLeave(msBox, String(ms), "the hold time");
        await B.waitFor(function () { return m().OpenPressMs === ms; }, 8000, "OpenPressMs on the page's model");
        await boxReads("after the hold time", function (f) { if (f.get(menu, "OpenPressMs") !== ms) return "reads OpenPressMs " + text(f.get(menu, "OpenPressMs")); });
        out.records.push({ line: 16628, check: "the hold time OpenPressMs " + msWas + " to " + ms + ", read on a fresh connection" });
        await resetTo(resetOf(picker("Opens On")), menu, "OpenPressIndex", pressWas, 16634, "Opens On's reset");
        await resetTo(resetOf(picker("Opens With")), rowId(), "SelectedKey", openWas, 16603, "Opens With's reset");

        // Steer With (16664-16669): a touchpad, whose Pad Half shows
        // (16878-16883), then Custom Axes, whose Steer X and Y show
        // (16683-16725), then its reset (16672).
        B.step("Steer With");
        var hostLabel = m().HostInputLabel;
        var hosts = list(m().HostOptions).filter(function (it) { return it && typeof it === "object"; });
        var hostWas = m().SelectedHost && m().SelectedHost.Descriptor;
        async function pickHost(match, what) {
            var target = hosts.filter(match)[0];
            if (!target) return null;
            await pickItem(hostLabel, hosts, function (it) { return it === target; }, hostLabel);
            await B.waitFor(function () { return m().SelectedHost && m().SelectedHost.Descriptor === target.Descriptor; }, 8000, "SelectedHost on the page's model");
            await boxReads("after " + what, function (f) { var h = hostOf(f); if (!h || h.Descriptor !== target.Descriptor) return "reads another host"; });
            out.records.push({ line: 16664, check: hostLabel + " picks host " + hosts.indexOf(target) + " of " + hosts.length + ": SelectedHost goes to the box whole and a fresh connection reads its Descriptor" });
            return target;
        }
        if (await pickHost(function (it) { return it.IsTouchpad === true; }, "a touchpad")) {
            await B.waitFor(function () { return m().ShowsHostHalfRow === true; }, 8000, "ShowsHostHalfRow");
            var halfWas = await pickSetting("Pad Half", "HostHalfOptions", "HostHalfIndex", 1, 16878);
            await resetTo(resetOf(picker("Pad Half")), menu, "HostHalfIndex", halfWas, 16884, "Pad Half's reset");
        } else {
            out.skipped.push({ line: 16878, why: "the box offers no touchpad host" });
        }
        if (await pickHost(function (it) { return it.Descriptor === "Custom"; }, "Custom Axes")) {
            await B.waitFor(function () { return m().ShowsCustomAxesRows === true; }, 8000, "ShowsCustomAxesRows");
            var axes = [["Steer X", "CustomX", 16683, 16700], ["Steer Y", "CustomY", 16708, 16725]];
            for (var j = 0; j < axes.length; j++) {
                var axisWas = await pickInput(axes[j][0], menu, axes[j][1] + "ChoicesView", axes[j][1] + "Selected", desc,
                    function (it) { return !!it.Descriptor; }, axes[j][2]);
                await resetTo(resetOf(picker(axes[j][0])), menu, axes[j][1] + "Selected", axisWas, axes[j][3], axes[j][0] + "'s reset");
            }
        } else {
            out.skipped.push({ line: 16683, why: "the box offers no Custom Axes host" });
        }
        B.click(resetOf(picker(hostLabel)), hostLabel + "'s reset");
        await B.waitFor(function () { return m().SelectedHost && m().SelectedHost.Descriptor === hostWas; }, 8000, "the first host back on the page's model");
        await boxReads("after " + hostLabel + "'s reset", function (f) { var h = hostOf(f); if (!h || h.Descriptor !== hostWas) return "reads another host"; });
        out.records.push({ line: 16672, check: hostLabel + "'s reset puts SelectedHost back to the menu's first host, read on a fresh connection" });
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
