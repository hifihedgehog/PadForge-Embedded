// Checks the theme builder (Views/ThemeBuilderDialog.xaml and .xaml.cs,
// pages/theme-builder.js) on a box. The Settings page's New Theme opens it
// (SettingsPage.xaml 397-399), and so do a theme file's Edit and Enter on a
// file's tile (ThemeGallery.xaml 93-97, ThemeGallery.xaml.cs 296-300 and
// 324-338). The run opens it with New Theme and reads its words, types a
// name of spaces and then its own, drags the picker that Accent's swatch
// opens, types a color in Accent's box, picks Light and saves. The box
// writes the theme beside its program under the typed name, lists it and
// picks it (614-653). Then the file's Edit opens the builder on the file,
// the run types another Accent and saves it to the same file, Enter on the
// file's tile opens it again with that color, and Cancel closes it. Last,
// New Theme opens it again, a typed Background changes the look the page
// wears, and Cancel puts the look back (128-136).
//
// The clean-up cancels a builder still open, takes the file's tile off the
// list (309-322) and puts back the theme and the group the box started
// with. The file stays beside the program, as PadForge leaves a removed
// file where it is, and is deleted by hand after the run, by its name. The
// notes give PadForge's words, colors and counts only, and name no starter.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ThemeBuilderDialog.xaml");
    var NAME = "PadForge Builder Check", FILE_ID = "File:" + NAME + ".pftheme";
    var FIRST = "#3366CC", SECOND = "#CC6633", GROUND = "#203040";

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Save: "Save",                                             // 62
        Cancel: "Cancel",                                         // 63
        Light: "Light",                                           // 1100
        Dark: "Dark",                                             // 1101
        NewTheme: "New Theme" + String.fromCharCode(0x2026),      // 1102
        EditTheme: "Edit Theme",                                  // 1108
        NewTitle: "New Theme",                                    // 1121
        Subtitle: "PadForge wears the theme while you build it.", // 1122
        DefaultName: "My Theme",                                  // 1124
        PickColor: "Pick a Color"                                 // 1149
    };
    // The four colors' words in BuildColorRows' order (1141, 1143, 1145, 1147).
    var COLORS = ["Background", "Accent", "Secondary", "Attention"];

    var s0 = null, g0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function gallery() { var s = vm(); return s && s.ThemeGallery; }
    function tiles() { var g = gallery(), sh = g && g.Shown; return sh && Array.isArray(sh.Tiles) ? sh.Tiles : []; }
    function files() { return tiles().filter(function (t) { return t && t.IsFile === true; }); }
    function ours() { return files().filter(function (t) { return typeof t.Id === "string" && t.Id.indexOf("File:" + NAME) === 0; }); }
    function idOf(v) { return typeof v === "string" ? v : ""; }
    function state() { var s = vm(); return { index: s.SelectedThemeIndex, id: idOf(s.SelectedThemeId) }; }
    // The look the page wears, as its theme and colors alone: each new look
    // comes as new objects, whose $id and $type the text leaves out.
    function sig() {
        var r = M.root(), l = r && r.Look;
        return JSON.stringify(l && Array.isArray(l.Colors) ? l.Colors : null, function (k, v) { return k === "$id" || k === "$type" ? undefined : v; }) +
            "|" + document.documentElement.getAttribute("data-theme");
    }
    function builder() { var s = vm(), d = s && s.ThemeBuilderDialog; return d && typeof d === "object" && d.$id !== undefined ? d : null; }
    function frame() { return q(".pr-dialog.tb-dialog"); }
    function rows(d) { return list((d || builder() || {}).ColorRowsRows); }
    function hexOf(i, d) { var r = rows(d)[i]; return r && typeof r.HexText === "string" ? r.HexText : ""; }
    function hex2(v) { return (v < 16 ? "0" : "") + v.toString(16).toUpperCase(); }
    function tileEl(id) {
        return qa("#page-settings .tg-item").filter(function (el) { return el.boxTile && el.boxTile.Id === id; })[0] || null;
    }
    function newThemeButton() {
        return qa('#page-settings .st-card[data-card="Appearance"] .st-theme-buttons button')
            .filter(function (b) { return b.textContent === W.NewTheme; })[0] || null;
    }
    function foot(f) {
        var bs = qa(".pr-dlg-foot button", f);
        return {
            cancel: bs.filter(function (b) { return b.textContent === W.Cancel; })[0] || null,
            save: bs.filter(function (b) { return b.textContent === W.Save; })[0] || null
        };
    }
    // A row of the colors as a fresh connection reads it.
    function freshRow(fr, d, i) {
        var r = list(fr.get(d.$id, "ColorRowsRows"))[i];
        if (r && r.$ref !== undefined) r = fr.obj(r.$ref);
        return r || {};
    }

    // The builder open on the box and drawn on the page, with its four
    // colors, under the title given.
    async function opened(title, what) {
        var d = await B.waitFor(function () { return builder(); }, 15000, what + ": the box's builder");
        var f = await B.waitFor(function () { return frame(); }, 5000, what + ": the page's window");
        await B.waitFor(function () { return rows(d).length === 4 && qa("input.tb-hex", f).length === 4; }, 5000, what + ": the four colors");
        var t = q(".pr-dlg-title", f), sub = q(".pr-dlg-subtitle", f);
        if (d.Title !== title || !t || t.textContent !== title) throw new Error(what + ": the title is not " + title);
        if (d.Subtitle !== W.Subtitle || !sub || sub.textContent !== W.Subtitle) throw new Error(what + ": the line under the title is not PadForge's");
        return { d: d, f: f };
    }

    // The look's colors that differ between two of sig's texts, each as key,
    // then the first value and the second.
    function lookDiff(a, b) {
        function parse(t) {
            var i = t.lastIndexOf("|"), m = {};
            (JSON.parse(t.slice(0, i)) || []).forEach(function (c) { m[c.Key] = JSON.stringify(c.Value || c.Stops || null); });
            return { theme: t.slice(i + 1), m: m };
        }
        var x = parse(a), y = parse(b), found = [];
        if (x.theme !== y.theme) found.push("theme " + x.theme + " then " + y.theme);
        Object.keys(Object.assign({}, x.m, y.m)).sort().forEach(function (k) {
            if (x.m[k] !== y.m[k]) found.push(k + " " + x.m[k] + " then " + y.m[k]);
        });
        return found;
    }

    // Waits for the look to come back to want, and notes what still
    // differs when it does not.
    async function lookBack(want, what) {
        try {
            await B.waitFor(function () { return sig() === want; }, 8000, what);
        } catch (e) {
            var found = lookDiff(want, sig());
            out.notes.push(found.length + " parts of the look differ: " + found.slice(0, 10).join(", "));
            throw e;
        }
    }

    async function closed(what) {
        await B.waitFor(function () { return !builder() && !frame(); }, 15000, what);
    }

    // The look the page wears once it has held still for 600 ms.
    async function settled(what) {
        var last = sig(), since = Date.now();
        await B.waitFor(function () {
            var now = sig();
            if (now !== last) { last = now; since = Date.now(); }
            return Date.now() - since >= 600;
        }, 10000, what);
        return last;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { var r = M.root(); return vm() && r.Look && Array.isArray(r.Look.Colors) && r.Look.Colors.length; }, 20000, "the box's Settings and look");
        if (builder()) throw new Error("a builder is open already, so nothing was changed");
        if (ours().length) throw new Error("a theme file named for this run is listed already, so nothing was changed");
        s0 = state();
        g0 = vm().SelectedSettingsGroup;
        if (g0 !== "General") {
            B.click(qa("#page-settings .st-group-list .st-group-button")[0], "General");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "General"; }, 5000, "the General group");
        }
        await B.waitFor(function () { return newThemeButton(); }, 10000, "New Theme");
        var files0 = files().length;
        await settled("the look before New Theme");

        B.step("New Theme");
        B.click(newThemeButton(), "New Theme");
        var o = await opened(W.NewTitle, "New Theme");
        var d = o.d, f = o.f;
        var name = q("input.tb-name", f), base = q("select.tb-base", f);
        var swatches = qa("button.tb-swatch", f), boxes = qa("input.tb-hex", f), plate = q(".ui-color-picker.tb-plate", f);
        if (!name || !base || swatches.length !== 4 || boxes.length !== 4 || !plate) throw new Error("the builder's parts are not all drawn");
        if (d.NameBoxText !== W.DefaultName || name.value !== W.DefaultName) throw new Error("the name is not " + W.DefaultName);
        if (d.NameBoxMaxLength !== 80 || name.maxLength !== 80) throw new Error("the name box does not hold 80 at most");
        out.notes.push("the name box holds the focus with its name selected: " +
            (document.activeElement === name && name.selectionStart === 0 && name.selectionEnd === name.value.length));
        // Position's and Show the Game's Logo's rows are in the page, hidden
        // while the builder has no picture (settings-theme-picture.js).
        var labels = qa(".pr-dlg-label", f).filter(function (l) { return l.getClientRects().length > 0; }).map(function (l) { return l.textContent; });
        if (labels.slice(2).join() !== COLORS.join()) throw new Error("the colors' labels are " + JSON.stringify(labels.slice(2)));
        rows(d).forEach(function (r, i) {
            if (r.Label !== COLORS[i] || !/^#[0-9A-F]{6}$/.test(r.HexText) || r.Chip !== r.HexText || boxes[i].value !== r.HexText)
                throw new Error(COLORS[i] + "'s row does not read as its color");
            if (r.SwatchName !== COLORS[i] + ", " + W.PickColor || swatches[i].getAttribute("aria-label") !== r.SwatchName || swatches[i].title !== W.PickColor)
                throw new Error(COLORS[i] + "'s swatch is not named as PadForge names it");
            if (r.HexName !== COLORS[i] || boxes[i].getAttribute("aria-label") !== COLORS[i] || boxes[i].maxLength !== 7)
                throw new Error(COLORS[i] + "'s box is not named or held as PadForge's");
            if (r.Picking !== false || swatches[i].getAttribute("aria-pressed") !== "false") throw new Error(COLORS[i] + "'s swatch is down");
        });
        if (d.PickerVisible !== false || !plate.hidden) throw new Error("the picker shows with no swatch down");
        var baseWords = Array.prototype.map.call(base.options, function (x) { return x.textContent; });
        if (baseWords.join() !== [W.Dark, W.Light].join()) throw new Error("Base offers " + JSON.stringify(baseWords));
        var buttons = foot(f);
        if (!buttons.cancel || !buttons.save) throw new Error("the foot does not hold Cancel and Save");
        if (buttons.save.disabled || d.SaveButtonEnabled !== true) throw new Error("Save is off with a name");
        var fr = await B.fresh();
        if (fr.get(d.$id, "Title") !== W.NewTitle || fr.get(d.$id, "NameBoxText") !== W.DefaultName) throw new Error("a fresh connection reads another title or name");
        out.notes.push("New Theme opened the builder: " + JSON.stringify([d.Title, d.Subtitle]) + ", base " + baseWords[d.BaseBoxSelectedIndex] +
            ", colors " + rows(d).map(function (r) { return r.HexText; }).join(" ") + ", " + files0 + " theme files listed");

        B.step("the name");
        await B.typeThenLeave(name, "   ", "the name box");
        await B.waitFor(function () { return d.NameBoxText === "   " && d.SaveButtonEnabled === false && buttons.save.disabled; }, 8000, "Save off for a name of spaces");
        await B.typeThenLeave(name, NAME, "the name box");
        await B.waitFor(function () { return d.NameBoxText === NAME && d.SaveButtonEnabled === true && !buttons.save.disabled; }, 8000, "Save on for the run's name");
        fr = await B.fresh();
        if (fr.get(d.$id, "NameBoxText") !== NAME || fr.get(d.$id, "SaveButtonEnabled") !== true) throw new Error("a fresh connection does not read the typed name with Save on");
        out.notes.push("a name of spaces turned Save off, and the run's name turned it on, read on a fresh connection");

        B.step("Accent's swatch");
        B.click(swatches[1], "Accent's swatch");
        await B.waitFor(function () {
            var r = rows(d)[1];
            return r && r.Picking === true && d.PickerVisible === true && swatches[1].getAttribute("aria-pressed") === "true" && !plate.hidden;
        }, 8000, "the picker open on Accent");
        var accent0 = hexOf(1, d);
        if (d.PickerRed !== parseInt(accent0.substr(1, 2), 16) || d.PickerGreen !== parseInt(accent0.substr(3, 2), 16) || d.PickerBlue !== parseInt(accent0.substr(5, 2), 16))
            throw new Error("the picker does not open on Accent's color");
        var square = q(".ui-color-frame", plate);
        var w = square.clientWidth, ht = square.clientHeight, place = f.getBoundingClientRect();
        B.reachable(square, "the picker's square");
        // The real mouse, whose press reaches the window's own drag too.
        var corner = square.getBoundingClientRect();
        await B.mouseDrag([[0.2, 0.3], [0.25, 0.35], [0.3, 0.4]].map(function (p) {
            return [corner.left + square.clientLeft + w * p[0], corner.top + square.clientTop + ht * p[1]];
        }));
        var after = f.getBoundingClientRect();
        if (Math.abs(after.left - place.left) > 0.5 || Math.abs(after.top - place.top) > 0.5)
            throw new Error("a drag on the picker moved the window by " + [after.left - place.left, after.top - place.top]);
        // The color the drag ends on, which the picker holds in its data-r,
        // data-g and data-b (pages/pad-kit.js, colorPicker) and sends to the
        // box in the frames after the drag.
        var bytes = ["data-r", "data-g", "data-b"].map(function (k) { return Number(plate.getAttribute(k)); });
        var picked = "#" + bytes.map(hex2).join("");
        if (picked === accent0) throw new Error("the drag left the picker on Accent's color");
        // Saturation runs across, and value from the foot up.
        var most = Math.max.apply(null, bytes), least = Math.min.apply(null, bytes);
        if (Math.abs(most / 255 - 0.6) > 0.02 || Math.abs(1 - least / most - 0.3) > 0.02)
            throw new Error("the drag ended at another color than the pointer's: " + picked);
        await B.waitFor(function () {
            var r = rows(d)[1];
            return d.PickerRed === bytes[0] && d.PickerGreen === bytes[1] && d.PickerBlue === bytes[2] &&
                r && r.HexText === picked && r.Chip === picked && boxes[1].value === picked;
        }, 8000, "a drag on the picker writing Accent");
        fr = await B.fresh();
        if (freshRow(fr, d, 1).HexText !== picked) throw new Error("a fresh connection reads another Accent after the drag");
        B.click(swatches[1], "Accent's swatch again");
        await B.waitFor(function () {
            var r = rows(d)[1];
            return r && r.Picking === false && d.PickerVisible === false && swatches[1].getAttribute("aria-pressed") === "false" && plate.hidden;
        }, 8000, "the picker closed");
        out.notes.push("Accent's swatch opened the picker on " + accent0 + ", a drag wrote " + picked + ", the color under its end, into Accent, read on a fresh connection, with the window in its place, and a second click closed it");

        B.step("Accent's box");
        var beforeBox = await settled("the look before Accent's box");
        await B.typeThenLeave(boxes[1], FIRST, "Accent's box");
        await B.waitFor(function () { var r = rows(d)[1]; return r && r.HexText === FIRST && r.Chip === FIRST && boxes[1].value === FIRST; }, 8000, "Accent at " + FIRST);
        await B.waitFor(function () { return sig() !== beforeBox; }, 8000, "the look after Accent's box");
        fr = await B.fresh();
        if (freshRow(fr, d, 1).HexText !== FIRST) throw new Error("a fresh connection reads another Accent after the box");
        out.notes.push(FIRST + " typed in Accent's box set its chip, read on a fresh connection, and changed the look the page wears");

        B.step("Light");
        await B.comboPick(base, function (x) { return x.textContent === W.Light; }, "Base");
        await B.waitFor(function () { return d.BaseBoxSelectedIndex === 1 && B.comboShows(base) === W.Light; }, 8000, "Light picked");
        await B.waitFor(function () { return document.documentElement.getAttribute("data-theme") === "Light"; }, 8000, "the page in a light look");
        fr = await B.fresh();
        if (fr.get(d.$id, "BaseBoxSelectedIndex") !== 1) throw new Error("a fresh connection reads another base");
        if (hexOf(1, d) !== FIRST) throw new Error("Light changed Accent, which was set");
        out.notes.push("Light set BaseBoxSelectedIndex 1, read on a fresh connection, and the page wears a light look, with Accent kept");

        B.step("Save");
        B.click(buttons.save, "Save");
        await closed("the builder closed after Save");
        var tile = await B.waitFor(function () {
            var t = ours(), s = state();
            return t.length === 1 && s.id === t[0].Id ? t[0] : null;
        }, 15000, "the saved theme listed and picked");
        if (files().length !== files0 + 1) throw new Error("Save listed " + (files().length - files0) + " files");
        var id = tile.Id;
        fr = await B.fresh();
        if (fr.get(vm().$id, "SelectedThemeId") !== id || fr.get(vm().$id, "ThemeBuilderDialog") != null)
            throw new Error("a fresh connection reads another pick or a builder still open");
        out.notes.push("Save closed the builder and listed the theme, picked, read on a fresh connection, by the run's own name: " + (id === FILE_ID));

        B.step("Edit");
        var el = await B.waitFor(function () { var e = tileEl(id); return e && e.getAttribute("aria-selected") === "true" ? e : null; }, 8000, "the file's tile picked on the page");
        var edit = q(".tg-file-button.tg-edit", el);
        if (!edit || edit.title !== W.EditTheme) throw new Error("the file's tile draws no Edit under PadForge's tip");
        B.click(edit, "the file's Edit");
        o = await opened(W.EditTheme, "Edit");
        d = o.d;
        f = o.f;
        if (d.NameBoxText !== NAME || d.BaseBoxSelectedIndex !== 1 || hexOf(1, d) !== FIRST) throw new Error("Edit did not open the saved name, base and Accent");
        boxes = qa("input.tb-hex", f);
        await B.typeThenLeave(boxes[1], SECOND, "Accent's box");
        await B.waitFor(function () { return hexOf(1, d) === SECOND && boxes[1].value === SECOND; }, 8000, "Accent at " + SECOND);
        B.click(foot(f).save, "Save");
        await closed("the builder closed after Edit's Save");
        await B.waitFor(function () { var t = ours(); return t.length === 1 && t[0].Id === id && state().id === id; }, 15000, "the file still listed and picked");
        if (files().length !== files0 + 1) throw new Error("Edit's Save listed another file");
        out.notes.push("Edit opened the builder titled " + W.EditTheme + " on the file's name, base and Accent, and its Save kept the one file, picked");

        B.step("Enter");
        el = await B.waitFor(function () { return tileEl(id); }, 8000, "the file's tile");
        var beforeEnter = await settled("the look before Enter");
        await B.press(el, "Enter", "the file's tile");
        o = await opened(W.EditTheme, "Enter");
        d = o.d;
        f = o.f;
        if (hexOf(1, d) !== SECOND || d.NameBoxText !== NAME) throw new Error("Enter did not open the file as Edit's Save wrote it");
        B.click(foot(f).cancel, "Cancel");
        await closed("the builder closed after Cancel");
        if (state().id !== id) throw new Error("Cancel changed the theme picked");
        await lookBack(beforeEnter, "the look back after Cancel");
        out.notes.push("Enter on the file's tile opened it with " + SECOND + ", and Cancel closed it with the look and the pick kept");

        B.step("New Theme and Cancel");
        var beforeNew = await settled("the look before New Theme again");
        B.click(newThemeButton(), "New Theme");
        o = await opened(W.NewTitle, "New Theme again");
        d = o.d;
        f = o.f;
        var withOpen = await settled("the look with the builder open");
        boxes = qa("input.tb-hex", f);
        await B.typeThenLeave(boxes[0], GROUND, "Background's box");
        await B.waitFor(function () { return hexOf(0, d) === GROUND; }, 8000, "Background at " + GROUND);
        await B.waitFor(function () { return sig() !== withOpen; }, 8000, "the look after Background's box");
        B.click(foot(f).cancel, "Cancel");
        await closed("the builder closed after Cancel");
        await lookBack(beforeNew, "the look back after Cancel");
        if (ours().length !== 1 || files().length !== files0 + 1) throw new Error("Cancel listed a file");
        out.notes.push(GROUND + " typed in Background's box changed the look, and Cancel put the look back and listed nothing");

        B.step("Remove");
        // A theme built here lies on the box alone, so its X and the Delete
        // key ask first. Cancel keeps it, and Delete takes it off the list.
        function question() {
            return qa(".pr-dialog").filter(function (x) { var t = q(".pr-dlg-title", x); return t && t.textContent === "Delete " + NAME + "?"; })[0] || null;
        }
        var cross = q(".tg-file-button.tg-remove", await B.waitFor(function () { return tileEl(id); }, 8000, "the file's tile"));
        if (!cross || cross.title !== "Delete") throw new Error("the tile's X does not say Delete");
        B.click(cross, "the file's X");
        var asks = await B.waitFor(question, 8000, "the question before the theme goes");
        var answers = qa(".pr-dlg-foot button", asks);
        if (answers.map(function (x) { return x.textContent; }).join() !== "Cancel,Delete") throw new Error("the question's buttons are " + answers.map(function (x) { return x.textContent; }).join());
        B.click(answers[0], "Cancel");
        await B.waitFor(function () { return !question(); }, 8000, "the question closed");
        if (ours().length !== 1 || state().id !== id) throw new Error("Cancel took the theme off the list, or off the box");
        await B.press(tileEl(id), "Delete", "the file's tile");
        asks = await B.waitFor(question, 8000, "the question after the Delete key");
        B.click(qa(".pr-dlg-foot button", asks)[1], "Delete");
        await B.waitFor(function () { return !question() && ours().length === 0 && files().length === files0; }, 15000, "the theme gone");
        if (state().id === id) throw new Error("the theme that is gone is still picked");
        out.notes.push("The tile's X and the Delete key asked first, Cancel kept the theme and Delete took it off the list");

        out.records.push({ line: 1, check: "New Theme on the Settings page sends NewTheme_Click, and the box opens the builder titled New Theme with PadForge's line under it, read on a fresh connection. A theme file's Edit, and Enter on its tile, open it titled Edit Theme on the file's name, base and colors" });
        out.records.push({ line: 19, check: "Cancel sends Cancel, which closes the builder, lists nothing and puts back the look the page wore before it opened, after a typed Background had changed it" });
        out.records.push({ line: 21, check: "Save is off for a name of spaces and on for the run's name, read on a fresh connection. Save sends SaveButton_Click: the box writes the theme beside its program, lists it, picks it and closes the builder, read on a fresh connection. Opened by Edit, Save writes the same file, which Enter then opens with the new color" });
        out.records.push({ line: 31, check: "The name box opens holding My Theme, 80 at most, and the typed name sets NameBoxText, read on a fresh connection" });
        out.records.push({ line: 39, check: "Base offers Dark and Light, and Light sets BaseBoxSelectedIndex 1, read on a fresh connection, and the page wears a light look with Accent kept" });
        out.records.push({ line: 126, check: "Four rows, Background, Accent, Secondary and Attention, each with its swatch and its box of 7 named for it. #3366CC typed in Accent's box sets its chip, read on a fresh connection, and changes the look the page wears" });
        out.records.push({ line: 127, check: "Accent's swatch sends Swatch_Click: it stays down and the picker shows on Accent's color, a drag on the picker writes its color into Accent's box and chip, read on a fresh connection, and a second click hides it" });
        out.records.push({ file: "Views/SettingsPage.xaml", line: 394, check: "New Theme sends NewTheme_Click and the box opens the builder. A theme file's tile draws Edit before Remove, and Edit, and Enter on the tile, open the builder on the file, read back from the box" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (builder()) {
                M.invoke(builder(), "Cancel");
                await closed("the clean-up's Cancel");
            }
            var left = ours();
            for (var gone = 0; gone < left.length; gone++) {
                M.invoke(gallery(), "RemoveTile_Click", { Id: left[gone].Id });
                var asked = await B.waitFor(function () { return M.root().Main.Settings.ConfirmDialog; }, 8000, "the question before a theme goes");
                M.invoke(asked, "ActionButton_Click");
                await B.waitFor(function () { return !M.root().Main.Settings.ConfirmDialog; }, 8000, "the question gone");
            }
            await B.waitFor(function () { return ours().length === 0; }, 15000, "the run's file off the list");
            if (s0) {
                var now = state();
                if (now.id !== s0.id) M.set(vm(), "SelectedThemeId", s0.id);
                if (now.index !== s0.index) M.set(vm(), "SelectedThemeIndex", s0.index);
                await B.waitFor(function () { var s = state(); return s.index === s0.index && s.id === s0.id; }, 8000, "the theme put back");
            }
            if (typeof g0 === "string" && g0 && vm().SelectedSettingsGroup !== g0) {
                M.set(vm(), "SelectedSettingsGroup", g0);
                await B.waitFor(function () { return vm().SelectedSettingsGroup === g0; }, 8000, "the group put back");
            }
            var fc = await B.fresh();
            if (s0 && (fc.get(vm().$id, "SelectedThemeId") !== s0.id || fc.get(vm().$id, "SelectedThemeIndex") !== s0.index))
                throw new Error("a fresh connection reads another theme after the clean-up");
            if (fc.get(vm().$id, "ThemeBuilderDialog") != null) throw new Error("a fresh connection reads a builder after the clean-up");
            out.notes.push("clean-up: " + left.length + " of the run's files taken off the list, the theme and the group put back, read on a fresh connection");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ". " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
