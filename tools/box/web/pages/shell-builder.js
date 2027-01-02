// The colorway builder: New Colorway and Edit Colorway, the dialog that makes
// a colorway of the user's own out of colors and pictures and saves it as a
// file (Views/ColorwayBuilderDialog.xaml and its code), which the menu beside
// the colorway picker opens (shell-picker.js). The box holds it as
// root.ShellBuilder until it closes, when it goes back to null, with every
// rule of it (model/ShellBuilder.cs). The page draws the dialog from the
// members the box sends, sets the texts, the numbers and the picker's three
// bytes as they change, and sends each other change as a call, as the theme
// builder does (pages/theme-builder.js).
//
// The controller stands at the left from both sides, or on a narrow page over
// the rows, and wears every change at once (viewer3d.js, turntable). Save As
// writes a file and stays open on it. Save and Use writes it and puts it on.
// Cancel asks when something is not saved.
//
// BoxDialogWindow (pages/profiles.js) draws the window, and the section kit
// (pages/pad-kit.js) its rows. While it is open the box refuses every set
// and call outside it, and the page under it takes no press and no focus.
(function (global) {
    "use strict";

    var S = global.BoxShell, T = global.BoxThemeBuilder;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, line by key).
    var W = BoxWords({
        Common_Cancel: "Cancel", // 63
        Extras_Crosshair_OffsetX: "Horizontal Offset", // 592
        Extras_Crosshair_OffsetY: "Vertical Offset", // 593
        Extras_Crosshair_NoPictureChosen: "No picture chosen", // 605
        Extras_Crosshair_PictureSize: "Size", // 607
        Extras_Crosshair_Rotation: "Rotation", // 617
        ThemeBuilder_Name: "Name", // 1197
        ThemeBuilder_FromFile: "From a File\u2026", // 1203
        ThemeBuilder_NoPicture: "No Picture", // 1204
        ThemeBuilder_Colors: "Colors", // 1212
        ThemeBuilder_PictureFilter: "Pictures (*.png, *.jpg, *.bmp, *.gif, *.webp)|*.png;*.jpg;*.jpeg;*.bmp;*.gif;*.webp|All Files (*.*)|*.*", // 1224
        ColorwayBuilder_Author: "Author", // 1230
        ColorwayBuilder_About: "About", // 1231
        ColorwayBuilder_AboutTip: "A line about this colorway. It shows when someone points at it in the list.", // 1232
        ColorwayBuilder_AsIs: "As It Is", // 1233
        ColorwayBuilder_Front: "Front", // 1234
        ColorwayBuilder_Back: "Back", // 1235
        ColorwayBuilder_EachLetter: "Each Letter", // 1244
        ColorwayBuilder_Gloss: "Gloss", // 1245
        ColorwayBuilder_FrontPicture: "Front Picture", // 1246
        ColorwayBuilder_BackPicture: "Back Picture", // 1247
        ColorwayBuilder_PictureTip: "Lies on the controller as you see it from straight ahead. Where the picture is clear, the color under it shows.", // 1248
        ColorwayBuilder_Covers: "Covers", // 1249
        ColorwayBuilder_Layout: "Full Layout", // 1250
        ColorwayBuilder_LayoutTip: "One picture that covers every part, painted on the template. It goes on over the colors and the other pictures.", // 1251
        ColorwayBuilder_SaveTemplate: "Save Template\u2026", // 1252
        ColorwayBuilder_SaveTemplateTip: "Write a picture with the outline of every part, to paint on in any drawing program.", // 1253
        ColorwayBuilder_SaveAndUse: "Save and Use", // 1255
        ColorwayBuilder_PreviewTip: "Drag to turn the controller. Double-click to put it back.", // 1257
        Profiles_SaveAs: "Save As\u2026" // 3935
    });

    // How far a drag and a key turn a picture (Controls/ColorwayPreview.cs
    // 21).
    var TURN_PER_UNIT = 0.6, KEY_TURN = 15;

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }
    function upgrade(site) { if (global.BoxUI && global.BoxUI.upgrade) global.BoxUI.upgrade(site); }

    // The dialog drawn now, or null.
    var shown = null;

    // One of the dialog's calls, while it is the one shown.
    function call(v, name, arg) {
        if (shown === v && v.src.has(v.obj, name)) v.src.invoke(v.obj, name, arg);
    }

    // The controller in the colorway being built, from the front and from
    // the back (ColorwayBuilderDialog.xaml 38-58). A drag turns a picture and
    // so do the arrow keys, and a double-click or Home puts it back
    // (ColorwayPreview.cs). A finger that goes up or down over one scrolls
    // the dialog.
    function stage(v, site) {
        var d = v.obj, src = v.src, M3 = global.BoxModel3D;
        var frame = el("div", "sb-stage", null, site), table = null;
        var sides = [[W.ColorwayBuilder_Front, 0], [W.ColorwayBuilder_Back, 180]].map(function (side, i) {
            var half = el("div", "sb-side", null, frame);
            el("div", "tb-note sb-side-head", side[0], half).setAttribute("aria-hidden", "true");
            var canvas = el("canvas", "sb-canvas", null, half);
            canvas.setAttribute("role", "img");
            canvas.setAttribute("aria-label", side[0]);
            canvas.title = W.ColorwayBuilder_PreviewTip;
            canvas.tabIndex = 0;
            turning(canvas, function (yaw, pitch) { if (table) table.turn(i, yaw, pitch); }, function () { if (table) table.putBack(i); });
            return { canvas: canvas, yaw: side[1] };
        });
        function key() { return d.Look ? M3.lookKey(str(d.Family), d.Look) : null; }
        function wear() {
            var k = key();
            if (table && k) table.wear(k);
        }
        function none() { site.classList.add("sb-bare"); }
        function start() {
            var k = key();
            if (!v.live && shown !== v) return;
            if (!k || !M3.supported()) {
                none();
                return;
            }
            table = M3.turntable(sides, k, {
                ready: function () { frame.classList.add("ready"); },
                failed: function (why) {
                    if (global.console) global.console.warn("the colorway's pictures: " + why);
                    none();
                }
            });
        }
        if (!M3) {
            none();
            return;
        }
        M3.colorways().then(start);
        src.watch(d, "Look", wear);
        src.offs.push(function () { if (table) table.dispose(); });
        if (global.ResizeObserver) {
            var sizer = new ResizeObserver(function () { if (table) table.resize(); });
            sides.forEach(function (s) { sizer.observe(s.canvas); });
            src.offs.push(function () { sizer.disconnect(); });
        }
    }

    // The presses and keys that turn one picture and put it back.
    function turning(canvas, turn, putBack) {
        var last = null;
        canvas.addEventListener("pointerdown", function (e) {
            if (e.pointerType === "mouse" && e.button !== 0) return;
            last = { x: e.clientX, y: e.clientY };
            try { canvas.setPointerCapture(e.pointerId); } catch (x) { }
        });
        canvas.addEventListener("pointermove", function (e) {
            if (!last) return;
            turn((e.clientX - last.x) * TURN_PER_UNIT, (e.clientY - last.y) * TURN_PER_UNIT);
            last = { x: e.clientX, y: e.clientY };
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(function (t) {
            canvas.addEventListener(t, function () { last = null; });
        });
        canvas.addEventListener("dblclick", putBack);
        // The dialog moves with a press on its bare ground, and this press
        // is the picture's.
        canvas.addEventListener("mousedown", function (e) {
            if (e.button !== 0) return;
            e.preventDefault();
            e.stopPropagation();
            canvas.focus({ preventScroll: true });
        });
        canvas.addEventListener("keydown", function (e) {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            var by = { ArrowLeft: [-KEY_TURN, 0], ArrowRight: [KEY_TURN, 0], ArrowUp: [0, -KEY_TURN], ArrowDown: [0, KEY_TURN] }[e.key];
            if (by) turn(by[0], by[1]);
            else if (e.key === "Home") putBack();
            else return;
            e.preventDefault();
            e.stopPropagation();
        });
    }

    // A row with a text box that fills it (62-82). most names the member with
    // the most that can be typed. The next text row stands 8 under it.
    function textRow(v, Kit, words, prop, most, tip) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        row.classList.add("sb-words");
        var input = Kit.keyboardRing(src, h("input", "text-box pr-dlg-name sb-text"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", words);
        input.setAttribute("data-fills", "");
        if (tip) input.title = tip;
        function limit() {
            var n = d[most];
            if (typeof n === "number" && n > 0) input.maxLength = n;
            else input.removeAttribute("maxlength");
        }
        limit();
        src.watch(d, most, limit);
        src.watch(d, prop, T.liveText(src, input, function (t) {
            if (shown === v) src.set(d, prop, t);
        }, function () { return str(d[prop]); }));
        row.add(T.label(words, tip), input);
        return { row: row, input: input };
    }

    // A row's reset. label gives the setting's words, which a new language
    // changes with the row.
    function reset(v, words, command, arg) {
        var b = T.button("quiet-reset");
        b.setAttribute("data-ui", "SettingResetButton");
        b.setAttribute("data-setting-label", words);
        b.addEventListener("click", function () { call(v, command, arg); });
        return b;
    }

    // A slider that fills its row, the value typed in place, its unit and the
    // reset. The sliders of the dialog move by 1 and by large, and the values
    // are whole numbers. name is what a screen reader hears, where it is more
    // than the row's words.
    function sliderRow(v, Kit, o) {
        var d = v.obj, src = v.src, row = Kit.settingRow({ minHeight: o.minHeight }), name = o.name || o.words;
        var slider = Kit.uiSlider(src, d, o.prop, { min: o.min, max: o.max, small: 1, large: o.large, int: true, label: name });
        slider.setAttribute("data-fills", "");
        var box = Kit.valueEdit(src, d, o.prop, {
            int: true, lo: o.min, hi: o.max, box: "sh-value-edit", label: name, format: function (n) { return Kit.fixedF(n, 0); }
        });
        box.style.minWidth = "42px";
        v.numbers.push(box);
        row.add(T.label(o.words), slider, box, h("span", "sh-unit", o.unit), reset(v, name, o.reset, o.arg));
        return row;
    }

    // A number box writes when it is left, and Enter and Escape leave none.
    // What stands in one counts as typed (TakeTyped, ColorwayBuilderDialog
    // .xaml.cs 535-540).
    function takeTyped(v) { v.numbers.forEach(function (box) { box.commit(); }); }

    // Scrolls the dialog the least way that shows a row with what stands
    // under it, the row at the top where there is no room for both. On a
    // narrow page the rows scroll under the controller's pictures.
    function bringIntoView(v, row, under) {
        var body = v.body.getBoundingClientRect(), at = row.getBoundingClientRect(), from = body.top, to = body.bottom;
        var stage = v.body.querySelector(".sb-stage").getBoundingClientRect();
        if (stage.right > at.left && stage.left < at.right) from = Math.max(from, stage.bottom);
        var end = under.getBoundingClientRect().bottom + parseFloat(global.getComputedStyle(under).marginBottom);
        end = Math.min(end, at.top + to - from);
        if (at.top < from) v.body.scrollTop += at.top - from;
        else if (end > to) v.body.scrollTop += end - to;
    }

    // The colors (83-89, BuildColorRows): a row for each part of the
    // controller and one for the letters of its buttons, then the four
    // letters by themselves in a row of swatches, and the picker under the
    // row whose swatch is down. An empty box leaves a part as it is.
    function colors(v, Kit, stack) {
        var d = v.obj, src = v.src, site = el("div", "sb-colors"), rows = [];
        T.head3(W.ThemeBuilder_Colors, "tb-head", stack);
        stack.appendChild(site);
        var plate = Kit.colorPicker(src, d, ["PickerRed", "PickerGreen", "PickerBlue"]);
        plate.classList.add("tb-plate");
        var letters = letterRow(v, Kit), picking = null;
        function sync() {
            var now = list(d.ColorRowsRows);
            while (rows.length < now.length) {
                var r = T.colorRow(v, Kit, rows.length, 38);
                r.reset = reset(v, "", "ResetColor_Click", { Index: rows.length });
                r.row.add(r.reset);
                rows.push(r);
            }
            rows.forEach(function (r, i) {
                r.sync();
                r.row.querySelector(".tb-hex").placeholder = W.ColorwayBuilder_AsIs;
                r.reset.setAttribute("data-setting-label", now[i] ? str(now[i].Label) : "");
                if (r.row.parentNode !== site) site.appendChild(r.row);
            });
            letters.sync();
            if (letters.row.parentNode !== site || letters.row.previousSibling === null) site.appendChild(letters.row);
            upgrade(site);
            place();
        }
        // The picker stands under the row it is for, and both are scrolled
        // into view as it opens (StartPicking, 329-347).
        function place() {
            var at = now(d.ColorRowsRows), letter = now(d.LetterRows), row = at >= 0 && rows[at] ? rows[at].row : letter >= 0 ? letters.row : null;
            plate.hidden = d.PickerVisible !== true;
            if (row && row.nextSibling !== plate) site.insertBefore(plate, row.nextSibling);
            else if (!plate.parentNode) site.appendChild(plate);
            var opened = plate.hidden || !row ? null : at >= 0 ? "part " + at : "letter " + letter;
            if (opened && opened !== picking) src.frame(showPicker);
            picking = opened;
        }
        function showPicker() {
            if (!plate.hidden && plate.previousSibling) bringIntoView(v, plate.previousSibling, plate);
        }
        function now(of) { return list(of).findIndex(function (r) { return r && r.Picking === true; }); }
        sync();
        src.watch(d, ["ColorRowsRows", "LetterRows"], sync);
        src.watch(d, "PickerVisible", place);
        v.firstSwatch = rows[0] ? rows[0].row.querySelector(".tb-swatch") : null;
    }

    // Each Letter: a swatch for each of the four, with the mark of its button
    // on it, and one reset for all of them.
    function letterRow(v, Kit) {
        var d = v.obj, src = v.src, row = Kit.settingRow({ minHeight: 38 }), end = h("span", "tb-color-end"), swatches = [];
        row.add(T.label(W.ColorwayBuilder_EachLetter), end, reset(v, W.ColorwayBuilder_EachLetter, "ResetLetters_Click", {}));
        function sync() {
            var now = list(d.LetterRows);
            row.hidden = !now.length;
            while (swatches.length < now.length) add(swatches.length);
            swatches.forEach(function (s, i) {
                var r = now[i];
                s.button.hidden = !r;
                if (!r) return;
                s.button.title = str(r.SwatchTip);
                s.button.setAttribute("aria-label", str(r.SwatchName));
                s.button.setAttribute("aria-pressed", r.Picking === true ? "true" : "false");
                s.chip.textContent = str(r.Sign);
                s.chip.style.background = str(r.Chip);
                s.chip.style.color = str(r.Ink);
            });
        }
        function add(i) {
            var b = T.button("tb-swatch", null), chip = el("span", "tb-chip sb-letter", null, b);
            chip.setAttribute("aria-hidden", "true");
            b.addEventListener("click", function () { if (v.live) call(v, "LetterSwatch_Click", { Index: i }); });
            end.appendChild(b);
            swatches.push({ button: b, chip: chip });
        }
        return { row: row, sync: sync, src: src };
    }

    // WPF-UI's CheckBox, the shared one (controls/controls.js), with its
    // words and the name a screen reader hears. show puts the box's own state
    // on it.
    function check(toggled) {
        var lab = h("label", "ui-check");
        lab.setAttribute("data-ui", "CheckBox");
        var input = el("input", null, null, lab), words = el("span", "ui-check-text", "", lab);
        input.type = "checkbox";
        input.addEventListener("change", toggled);
        return {
            el: lab,
            show: function (text, name, on) {
                words.textContent = text;
                input.setAttribute("aria-label", name);
                input.checked = on;
                if (global.BoxUI && global.BoxUI.refresh) global.BoxUI.refresh(input);
            }
        };
    }

    // The buttons that take a picture from a file and take it off again,
    // under a head with its tip, and the note while there is none. o is {
    // words, tip, file, none, enabled, before }: the calls, the member that
    // says there is a picture, and a button that comes first.
    function picture(v, stack, o) {
        var d = v.obj, src = v.src;
        T.head3(o.words, "tb-head", stack).title = o.tip;
        var line = el("div", "tb-sources", null, stack);
        var file = T.button("tb-small", W.ThemeBuilder_FromFile);
        file.setAttribute("aria-label", o.words + ", " + W.ThemeBuilder_FromFile);
        file.addEventListener("click", function () {
            var files = global.BoxBlissBox;
            if (v.posting || !files) return;
            files.pickFile(W.ThemeBuilder_PictureFilter, false, function (picked) {
                if (!picked.length || shown !== v) return;
                v.posting = true;
                files.postFiles(picked, str(d.Title)).then(function (tokens) {
                    v.posting = false;
                    if (tokens.length) call(v, o.file, { token: tokens[0] });
                });
            });
        });
        var none = T.button("tb-small", W.ThemeBuilder_NoPicture);
        none.setAttribute("aria-label", o.words + ", " + W.ThemeBuilder_NoPicture);
        none.addEventListener("click", function () {
            call(v, o.none);
            file.focus({ preventScroll: true });
        });
        if (o.before) line.appendChild(o.before);
        line.appendChild(file);
        line.appendChild(none);
        var note = el("div", "tb-note sb-none", W.Extras_Crosshair_NoPictureChosen, stack);
        function on() {
            none.disabled = d[o.enabled] !== true;
            note.hidden = d[o.enabled] === true;
        }
        on();
        src.watch(d, o.enabled, on);
    }

    // The picture of one side (ColorwaySideEditor.xaml): which file, how
    // large, where, how far turned, and the parts it covers. side is Front or
    // Back, as the box's members and calls begin. Both sides have the same
    // rows, so a screen reader hears with each control which side it is for
    // (Attach, ColorwaySideEditor.xaml.cs 34-64).
    function sidePicture(v, Kit, stack, side, words) {
        var d = v.obj, src = v.src, checks = [];
        function named(what) { return words + ", " + what; }
        var site = el("div", null, null, stack);
        site.setAttribute("role", "group");
        site.setAttribute("aria-label", words);
        picture(v, site, {
            words: words, tip: W.ColorwayBuilder_PictureTip, file: side + "File_Click", none: "No" + side + "_Click", enabled: "No" + side + "ButtonEnabled"
        });
        var place = el("div", "sb-place", null, site);
        [["Size", W.Extras_Crosshair_PictureSize, 10, 400, 10, "%"], ["OffsetX", W.Extras_Crosshair_OffsetX, -100, 100, 10, "%"],
            ["OffsetY", W.Extras_Crosshair_OffsetY, -100, 100, 10, "%"], ["Turn", W.Extras_Crosshair_Rotation, -180, 180, 15, "\u00B0"]].forEach(function (s) {
            place.appendChild(sliderRow(v, Kit, {
                words: s[1], name: named(s[1]), prop: side + s[0], min: s[2], max: s[3], large: s[4], unit: s[5], minHeight: 38,
                reset: "Reset" + side + "Placement_Click", arg: { Name: s[0] }
            }));
        });
        var covers = el("div", "sb-covers", null, place), column = el("div", null, null, covers);
        el("div", "pr-dlg-label", W.ColorwayBuilder_Covers, column);
        var parts = el("div", "sb-parts", null, column);
        parts.setAttribute("role", "group");
        parts.setAttribute("aria-label", named(W.ColorwayBuilder_Covers));
        covers.appendChild(reset(v, named(W.ColorwayBuilder_Covers), "Reset" + side + "Placement_Click", { Name: "Covers" }));
        function sync() {
            var now = list(d[side + "OnRows"]);
            place.hidden = d[side + "Visible"] !== true;
            now.forEach(function (r, i) {
                if (checks[i]) return;
                checks[i] = check(function () { call(v, side + "On_Click", { Index: i }); });
                parts.appendChild(checks[i].el);
            });
            upgrade(parts);
            checks.forEach(function (c, i) {
                c.el.hidden = !now[i];
                if (now[i]) c.show(str(now[i].Label), named(str(now[i].Label)), now[i].On === true);
            });
        }
        sync();
        src.watch(d, [side + "OnRows", side + "Visible"], sync);
    }

    // One picture over everything, for people who paint (104-129). The
    // template shows where each part lies in it. A controller whose parts are
    // colored one by one has no layout to paint on.
    function layout(v, stack) {
        var d = v.obj, src = v.src, site = el("div", null, null, stack);
        var template = T.button("tb-small", W.ColorwayBuilder_SaveTemplate);
        template.title = W.ColorwayBuilder_SaveTemplateTip;
        template.addEventListener("click", function () { call(v, "Template_Click"); });
        picture(v, site, {
            words: W.ColorwayBuilder_Layout, tip: W.ColorwayBuilder_LayoutTip, file: "LayoutFile_Click", none: "NoLayout_Click",
            enabled: "NoLayoutButtonEnabled", before: template
        });
        var frame = el("div", "sb-layout", null, site), view = el("img", null, null, frame);
        view.alt = W.ColorwayBuilder_Layout;
        view.draggable = false;
        function draw() {
            var url = d.Look ? str(d.Look.Layout) : "";
            site.hidden = d.LayoutVisible === false;
            frame.hidden = d.NoLayoutButtonEnabled !== true || !url;
            if (url && view.getAttribute("src") !== url) view.src = url;
        }
        draw();
        src.watch(d, ["LayoutVisible", "NoLayoutButtonEnabled", "Look"], draw);
    }

    function body(v, Kit) {
        var site = h("div", "sb-columns");
        stage(v, site);
        var stack = el("div", "tb-stack", null, site);
        var name = textRow(v, Kit, W.ThemeBuilder_Name, "NameBoxText", "NameBoxMaxLength");
        v.name = name.input;
        stack.appendChild(name.row);
        stack.appendChild(textRow(v, Kit, W.ColorwayBuilder_Author, "AuthorBoxText", "AuthorBoxMaxLength").row);
        stack.appendChild(textRow(v, Kit, W.ColorwayBuilder_About, "AboutBoxText", "AboutBoxMaxLength", W.ColorwayBuilder_AboutTip).row);
        colors(v, Kit, stack);
        stack.appendChild(sliderRow(v, Kit, {
            words: W.ColorwayBuilder_Gloss, prop: "GlossSliderValue", min: 0, max: 100, large: 10, unit: "%", minHeight: 44, reset: "ResetGloss_Click"
        }));
        sidePicture(v, Kit, stack, "Front", W.ColorwayBuilder_FrontPicture);
        sidePicture(v, Kit, stack, "Back", W.ColorwayBuilder_BackPicture);
        layout(v, stack);
        return site;
    }

    function save(v) {
        if (shown !== v || v.obj.SaveButtonEnabled !== true) return;
        takeTyped(v);
        call(v, "SaveButton_Click");
    }

    // Cancel, Save As and Save and Use (20-29), which is the default button.
    function foot(v) {
        var d = v.obj, src = v.src;
        var cancel = T.button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        var as = T.button("pr-dlg-button", W.Profiles_SaveAs);
        as.addEventListener("click", function () {
            takeTyped(v);
            call(v, "SaveAsButton_Click");
        });
        var use = T.button("ember-primary pr-dlg-button", W.ColorwayBuilder_SaveAndUse);
        use.addEventListener("click", function () { save(v); });
        function enabled() {
            as.disabled = d.SaveAsButtonEnabled !== true;
            use.disabled = d.SaveButtonEnabled !== true;
        }
        enabled();
        src.watch(d, ["SaveButtonEnabled", "SaveAsButtonEnabled"], enabled);
        v.foot.appendChild(cancel);
        v.foot.appendChild(as);
        v.foot.appendChild(use);
    }

    function openDialog(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        var src = v.src;
        v.tallest = 760;
        v.numbers = [];
        v.cancel = function () {
            takeTyped(v);
            call(v, "Cancel");
        };
        v.enter = function () { save(v); };
        Win.frame(v, str(d.Title), { id: "sb-dlg", cls: "tb-dialog sb-dialog" });
        function words() {
            var title = v.frame.querySelector(".pr-dlg-title");
            if (title) title.textContent = str(d.Title);
            Win.subtitle(v, str(d.Subtitle));
        }
        Win.subtitle(v, str(d.Subtitle));
        src.watch(d, ["Title", "Subtitle"], words);
        v.body.appendChild(body(v, Kit));
        foot(v);
        Win.mount(v);
        Win.run(v);
        // New Colorway and Rename open at the name, and Edit Colorway at the
        // first color.
        if (d.AtName === false && v.firstSwatch) v.firstSwatch.focus({ preventScroll: true });
        else {
            v.name.focus({ preventScroll: true });
            v.name.select();
        }
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // The builder the box holds open, from each graph on.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var src = null;
        M.onGraph(function (root) {
            if (src) src.close();
            closeDialog(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            src = new Kit.Source();
            function sync() {
                var d = known(root.ShellBuilder);
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            src.watch(root, "ShellBuilder", sync);
            sync();
        });
    }

    follow();
})(window);
