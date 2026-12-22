// The theme builder: PadForge's ThemeBuilderDialog
// (Views/ThemeBuilderDialog.xaml and ThemeBuilderDialog.xaml.cs, bb59658c8,
// #591), which the Settings page's New Theme and a theme file's Edit and
// Enter open (pages/settings.js). The box runs the builder by its own
// lines, and Main.Settings.ThemeBuilderDialog holds it until it closes,
// when it goes back to null (model/ThemeBuilder.cs). The page draws the
// dialog from the members the box sends, sets NameBoxText as the name is
// typed, BaseBoxSelectedIndex as a base is picked, GameSearchBoxText as the
// Steam search is typed, PositionSliderValue as Position is dragged,
// LogoSwitchChecked as the logo is switched and the picker's three bytes as
// it is dragged, and sends each other change as a call. The box
// answers a set with the member's value, and sends every other member a
// handler changed after a set or a call (ThemeBuilder.cs, Changed).
//
// PadForge wears the theme while the builder is open (ShowPreview,
// ThemeBuilderDialog.xaml.cs 612), and the page wears the look the box has
// on (shell/look.js), so each change shows on the page behind the dialog.
// Closing it puts the look back (129-137).
//
// BoxDialogWindow (pages/profiles.js) draws the window, and the section
// kit (pages/pad-kit.js) its rows. While it is open the box refuses every
// set and call outside it, and the
// page under it takes no press and no focus.
//
// The box composes the picture (ThemePicture.cs, model/shims/BoxPictures.cs)
// and gives the page its address (model/PagePictures.cs).
(function (global) {
    "use strict";

    var S = global.BoxShell;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialog's markup names and the box does not send. The
    // title, the line under it, the base's two items and each color's
    // words come from the box.
    var W = BoxWords({
        Common_Save: "Save", // 62
        Common_Cancel: "Cancel", // 63
        ThemeBuilder_Name: "Name", // 1123
        ThemeBuilder_Base: "Base", // 1125
        ThemeBuilder_BaseTip: "The ground the theme stands on. A dark theme has light text, and a light theme has dark text.", // 1126
        ThemeBuilder_Picture: "Picture", // 1127
        ThemeBuilder_FromGame: "From a Steam Game\u2026", // 1128
        ThemeBuilder_FromFile: "From a File\u2026", // 1129
        ThemeBuilder_NoPicture: "No Picture", // 1130
        ThemeBuilder_Position: "Position", // 1135
        ThemeBuilder_PositionTip: "Moves the picture up or down in its window.", // 1136
        ThemeBuilder_ShowLogo: "Show the Game\u2019s Logo", // 1137
        ThemeBuilder_Colors: "Colors", // 1138
        ThemeBuilder_MatchPicture: "Match the Picture", // 1139
        ThemeBuilder_MatchPictureTip: "Takes the four colors from the picture.", // 1140
        ThemeBuilder_PictureFilter: "Pictures (*.png, *.jpg, *.bmp, *.gif, *.webp)|*.png;*.jpg;*.jpeg;*.bmp;*.gif;*.webp|All Files (*.*)|*.*", // 1150
        Settings_CommunityConfigs_Line: "PadForge connects to Steam\u2019s servers only when you search, open a config, check imported configs for updates or get a game\u2019s picture. No telemetry, no Steam account.", // 4939
        Workshop_EnableButton: "Enable Community Configs", // 4956
        Workshop_SearchPlaceholder: "Search Games", // 4957
        Workshop_Games: "Games" // 4958
    });

    function model() { return global.padforge && global.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function el(tag, cls, text, parent) {
        var e = h(tag, cls, text);
        if (parent) parent.appendChild(e);
        return e;
    }
    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }

    // The dialog drawn now, or null.
    var shown = null;

    // DialogLabel (Dialogs.xaml 124-130): 150 wide and 10 before what it
    // names, its words wrapping (pages/profiles.css, .pr-dlg-label).
    function label(words, tip) {
        var t = h("div", "pr-dlg-label", words);
        if (tip) t.title = tip;
        return t;
    }

    // A box whose text a TextChanged handler of the dialog reads as it is
    // typed (NameBox_TextChanged 316-319, OnHexChanged 230-234), as the SDL
    // dialog's boxes are (pages/devices-sdl.js, liveBox): each change of the
    // text goes to the box, an answer to a text still waiting leaves the
    // text alone, the last one puts the caret where WPF puts it after the
    // set (pad-kit.js, textSelection), and a text nobody here typed
    // replaces it. send(text) sends a change and read() reads the box's
    // text. Returns answered(), to run when the box's text may have
    // changed.
    function liveText(src, input, send, read) {
        var put = global.BoxPadKit.textSelection(src, input), waiting = [];
        put(read(), false);
        input.addEventListener("input", function () {
            waiting.push(input.value);
            send(input.value);
        });
        return function answered() {
            var t = read(), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (waiting.length) return;
                put(t, true);
            } else {
                waiting = [];
                put(t, false);
            }
        };
    }

    // The name row (28-34): DialogLabel and the name box, DialogTextBox
    // taking the row's room (SettingRow.Fills), at most 80 typed
    // (MaxLength, 31). Save is on only while the name has more than
    // spaces in it (316-319).
    function nameRow(v, Kit) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var input = v.name = Kit.keyboardRing(src, h("input", "text-box pr-dlg-name tb-name"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", W.ThemeBuilder_Name);
        input.setAttribute("data-fills", "");
        function limit() {
            var most = d.NameBoxMaxLength;
            if (typeof most === "number" && most > 0) input.maxLength = most;
            else input.removeAttribute("maxlength");
        }
        limit();
        src.watch(d, "NameBoxMaxLength", limit);
        var answered = liveText(src, input, function (t) {
            if (shown === v) src.set(d, "NameBoxText", t);
        }, function () { return str(d.NameBoxText); });
        src.watch(d, "NameBoxText", answered);
        row.add(label(W.ThemeBuilder_Name), input);
        return row;
    }

    // The base row (35-44): DialogLabel with its tip, and the base,
    // DialogSelect (Dialogs.xaml 180-187) at least 200 wide, whose two
    // items the box sends (41-42). A pick sets BaseBoxSelectedIndex, which
    // runs BaseBox_SelectionChanged (300-314).
    function baseRow(v, Kit) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var select = h("select", "tb-base");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.ThemeBuilder_Base);
        select.style.minWidth = "200px";
        function fill() {
            select.textContent = "";
            list(d.BaseBoxItems).forEach(function (words, i) {
                var opt = el("option", null, str(words), select);
                opt.value = String(i);
            });
            pick();
        }
        function pick() {
            var i = d.BaseBoxSelectedIndex;
            select.value = typeof i === "number" && i >= 0 ? String(i) : "";
            if (global.BoxUI && global.BoxUI.refresh) global.BoxUI.refresh(select);
        }
        fill();
        src.watch(d, "BaseBoxItems", fill);
        src.watch(d, "BaseBoxSelectedIndex", pick);
        select.addEventListener("change", function () {
            var i = Number(select.value);
            if (shown === v && i >= 0 && i === Math.floor(i)) src.set(d, "BaseBoxSelectedIndex", i);
        });
        row.add(label(W.ThemeBuilder_Base, W.ThemeBuilder_BaseTip), select);
        return row;
    }

    // One of the dialog's calls, while it is the one shown.
    function call(v, name, arg) {
        if (shown === v && v.src.has(v.obj, name)) v.src.invoke(v.obj, name, arg);
    }

    // A head of the body, DialogHead3 (Dialogs.xaml 140-146).
    function head3(words, cls, parent) {
        var t = el("div", "pr-dlg-head3 " + cls, words, parent);
        t.setAttribute("role", "heading");
        t.setAttribute("aria-level", "2");
        return t;
    }

    // Where the picture comes from (47-59): the head, then From a Steam
    // Game, From a File and No Picture, each DialogSmallQuietButton, in a
    // line that wraps, 8 between them and between its lines, each line at
    // least 30 tall. From a File opens the computer's file picker for the
    // kinds the dialog's file dialog offers first, posts the file and sends
    // FromFile_Click with its token (325-347), one file at a time. No
    // Picture is on while the dialog has one (413).
    function sources(v, stack) {
        var d = v.obj, src = v.src;
        head3(W.ThemeBuilder_Picture, "tb-picture-head", stack);
        var line = el("div", "tb-sources", null, stack);
        var game = button("tb-small", W.ThemeBuilder_FromGame);
        game.addEventListener("click", function () {
            v.toSearch = true;
            call(v, "FromGame_Click");
            v.panels();
        });
        var file = button("tb-small", W.ThemeBuilder_FromFile);
        file.addEventListener("click", function () {
            var files = global.BoxBlissBox;
            if (v.posting || !files) return;
            files.pickFile(W.ThemeBuilder_PictureFilter, false, function (picked) {
                if (!picked.length || shown !== v) return;
                v.posting = true;
                files.postFiles(picked).then(function (tokens) {
                    v.posting = false;
                    if (tokens.length) call(v, "FromFile_Click", { token: tokens[0] });
                });
            });
        });
        var none = button("tb-small", W.ThemeBuilder_NoPicture);
        none.addEventListener("click", function () { call(v, "NoPicture_Click"); });
        function on() { none.disabled = d.NoPictureButtonEnabled !== true; }
        on();
        src.watch(d, "NoPictureButtonEnabled", on);
        [game, file, none].forEach(function (b) { line.appendChild(b); });
    }

    // The Steam game search (61-84), 10 under the buttons, which From a
    // Steam Game opens. With Community Configs off it says so and offers
    // the switch, 8 under the line. On, it holds the search box,
    // DialogTextBox as wide as the dialog, the games, and the line that
    // says what the search or the picture's fetch is doing, DialogNote 8
    // under them, read out politely. Opening it puts the focus in the
    // search box (ShowLookupState, 446).
    function gameSearch(v, Kit, stack) {
        var d = v.obj, src = v.src;
        var panel = el("div", "tb-game", null, stack);
        var off = el("div", "tb-off", null, panel);
        el("div", "tb-note", W.Settings_CommunityConfigs_Line, off);
        var enable = button("tb-small", W.Workshop_EnableButton);
        enable.addEventListener("click", function () {
            v.toSearch = true;
            call(v, "EnableLookup_Click");
        });
        off.appendChild(enable);
        var search = el("div", "tb-search-panel", null, panel);
        var input = v.search = Kit.keyboardRing(src, h("input", "text-box tb-search"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.placeholder = W.Workshop_SearchPlaceholder;
        input.setAttribute("aria-label", W.Workshop_SearchPlaceholder);
        input.setAttribute("data-accepts-return", "");
        search.appendChild(input);
        src.watch(d, "GameSearchBoxText", liveText(src, input, function (t) {
            if (shown === v) src.set(d, "GameSearchBoxText", t);
        }, function () { return str(d.GameSearchBoxText); }));
        // GameSearchBox_KeyDown (464-470): Enter searches now, and Save
        // never hears it, since the dialog leaves Enter to a part marked
        // data-accepts-return (pages/profiles.js, dialogKeys).
        input.addEventListener("keydown", function (e) {
            if (e.key !== "Enter" || e.isComposing) return;
            e.preventDefault();
            e.stopPropagation();
            call(v, "GameSearchBox_KeyDown");
        });
        gameList(v, Kit, search);
        var status = el("div", "tb-note tb-status", null, search);
        status.setAttribute("aria-live", "polite");
        function said() {
            status.textContent = str(d.GameStatusText);
            status.hidden = d.GameStatusVisible !== true;
        }
        said();
        src.watch(d, ["GameStatusText", "GameStatusVisible"], said);
        v.panels = function () {
            panel.hidden = d.GamePanelVisible !== true;
            off.hidden = d.LookupOffPanelVisible !== true;
            search.hidden = d.SearchPanelVisible !== true;
            if (v.toSearch) src.later(0, function () {
                if (!v.toSearch || shown !== v || panel.hidden || search.hidden) return;
                v.toSearch = false;
                input.focus({ preventScroll: true });
            });
        };
        v.panels();
        src.watch(d, ["GamePanelVisible", "LookupOffPanelVisible", "SearchPanelVisible"], v.panels);
    }

    // The games the search found (74-79): DialogListBox at most 176 tall, 8
    // under the search box, while there are any (505), its rows in a scroll
    // view of its own that never scrolls sideways. A row is DialogListItem,
    // the game's name on one line, cut at its room's end (DisplayMemberPath,
    // 102). A click picks a row, and so does each arrow key, Home, End, Page
    // Up and Page Down as the focus moves with them, as in WPF's ListBox with
    // one row picked at a time (OnKeyDown, ListBox.cs 305-480). Space picks
    // the row with the focus, and so does Enter (472-480), which Save never
    // hears. The box gets the picture of the game picked (521-556). The
    // list's type-ahead search (wpf TextSearch.cs) is not ported.
    function gameList(v, Kit, parent) {
        var d = v.obj, src = v.src, rows = [];
        var box = el("div", "tb-games", null, parent);
        box.setAttribute("role", "listbox");
        box.setAttribute("aria-label", W.Workshop_Games);
        box.setAttribute("data-ui", "ScrollViewer");
        box.setAttribute("data-accepts-return", "");
        function picked() { return typeof d.GameListSelectedIndex === "number" ? d.GameListSelectedIndex : -1; }
        function pick(i) {
            if (i !== picked()) call(v, "GameList_SelectionChanged", { Index: i, Name: rows[i].textContent });
        }
        function mark() {
            var at = picked(), stop = at >= 0 && at < rows.length ? at : 0;
            rows.forEach(function (r, i) {
                r.setAttribute("aria-selected", i === at ? "true" : "false");
                r.tabIndex = i === stop ? 0 : -1;
            });
        }
        function fill() {
            box.textContent = "";
            rows = list(d.GameListItems).map(function (name, i) {
                var r = Kit.keyboardRing(src, el("div", "tb-game-row", null, box));
                el("span", "tb-game-name", str(name), r);
                r.setAttribute("role", "option");
                r.addEventListener("click", function () {
                    r.focus({ preventScroll: true });
                    pick(i);
                });
                return r;
            });
            mark();
        }
        function visible() { box.hidden = d.GameListVisible !== true; }
        function bring(i) { rows[i].scrollIntoView({ block: "nearest", inline: "nearest" }); }
        // The last row whole in the list's view going down, or the first
        // going up (GetFirstItemOnCurrentPage, wpf ItemsControl.cs
        // 2747-2853).
        function edge(down) {
            var view = box.getBoundingClientRect(), last = -1;
            for (var i = 0; i < rows.length; i++) {
                var r = rows[i].getBoundingClientRect();
                if (r.top < view.top - 0.5 || r.bottom > view.bottom + 0.5) continue;
                if (!down) return i;
                last = i;
            }
            return last;
        }
        // Page Up and Page Down (NavigateByPage, ItemsControl.cs 2193-2321),
        // as the sound list takes them (pages/pad-pick-sound.js).
        function page(at, down) {
            bring(at);
            var to = edge(down), before = box.scrollTop;
            if (to === at) {
                box.scrollTop = before + (down ? box.clientHeight : -box.clientHeight);
                if (box.scrollTop !== before) to = edge(down);
            }
            return to < 0 ? at : to;
        }
        function goes(key, at) {
            switch (key) {
                case "ArrowUp": return at - 1;
                case "ArrowDown": return at + 1;
                case "Home": return 0;
                case "End": return rows.length - 1;
                case "PageUp": return page(at, false);
                case "PageDown": return page(at, true);
                case "Enter": case " ": return at;
                default: return null;
            }
        }
        box.addEventListener("keydown", function (e) {
            if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
            var at = rows.indexOf(document.activeElement);
            if (at < 0) return;
            var to = goes(e.key, at);
            if (to === null) return;
            e.preventDefault();
            e.stopPropagation();
            if (to < 0 || to >= rows.length) return;
            rows[to].focus({ preventScroll: true });
            bring(to);
            pick(to);
        });
        fill();
        visible();
        src.watch(d, "GameListItems", fill);
        src.watch(d, "GameListSelectedIndex", mark);
        src.watch(d, "GameListVisible", visible);
    }

    // The picture as the theme will draw it (86-98): 1176 by 240 units at
    // the dialog's width, 12 under what is over it, on the theme's own
    // background, square inside an edge of 1 in SteelLineBrush with corners
    // 6, left to right under every language, while there is one. The box
    // composes it again for each change and writes its PNG when the page
    // asks, so the page asks for one at a time: a change that comes while one
    // is on its way waits, and the last one is asked for next. The old
    // picture stays until the new one is here.
    function pictureFrame(v, stack) {
        var d = v.obj, src = v.src, drawn = "", busy = false;
        var frame = el("div", "tb-frame", null, stack);
        var ground = el("div", "tb-ground", null, frame);
        var img = el("img", "tb-picture", null, ground);
        img.alt = W.ThemeBuilder_Picture;
        img.draggable = false;
        function draw() {
            frame.hidden = d.PictureFrameVisible !== true;
            ground.style.background = str(d.PictureGroundFill);
            var url = str(d.PictureViewSource);
            if (busy || url === drawn) return;
            drawn = url;
            if (!url) {
                img.removeAttribute("src");
                return;
            }
            busy = true;
            var next = new Image();
            next.onload = next.onerror = function (e) {
                busy = false;
                if (shown !== v) return;
                if (e.type === "load") img.src = url;
                draw();
            };
            next.src = url;
        }
        draw();
        src.watch(d, ["PictureFrameVisible", "PictureGroundFill", "PictureViewSource"], draw);
    }

    // Position (99-105), while the picture comes from a file or a game: a
    // slider from 0 to 100 that fills the row, whose keys move it by 1 and
    // 10, and its reset. Show the Game's Logo (106-113), while the picture
    // came with a logo: the switch and its reset.
    function pictureRows(v, Kit, stack) {
        var d = v.obj, src = v.src;
        var place = Kit.settingRow({ minHeight: 44 });
        var slider = Kit.uiSlider(src, d, "PositionSliderValue", { min: 0, max: 100, small: 1, large: 10, label: W.ThemeBuilder_Position });
        slider.setAttribute("data-fills", "");
        place.add(label(W.ThemeBuilder_Position, W.ThemeBuilder_PositionTip), slider,
            Kit.settingReset(src, d, "ResetPosition_Click", W.ThemeBuilder_Position));
        var logo = Kit.settingRow({ minHeight: 44 });
        logo.add(label(W.ThemeBuilder_ShowLogo), Kit.switchCheck(src, d, "LogoSwitchChecked", W.ThemeBuilder_ShowLogo),
            Kit.settingReset(src, d, "ResetLogo_Click", W.ThemeBuilder_ShowLogo));
        function rowsShown() {
            place.hidden = d.PositionRowVisible !== true;
            logo.hidden = d.LogoRowVisible !== true;
        }
        rowsShown();
        src.watch(d, ["PositionRowVisible", "LogoRowVisible"], rowsShown);
        stack.appendChild(place);
        stack.appendChild(logo);
    }

    // The colors' line (115-125): the head, and at the line's end Match the
    // Picture, DialogSmallQuietButton, on while the dialog has a picture
    // (414), which takes the four colors from it (286-300). It goes under
    // the head where the two do not fit, 6 between them.
    function colorsLine(v, stack) {
        var d = v.obj, src = v.src;
        var line = el("div", "tb-colors-line", null, stack);
        head3(W.ThemeBuilder_Colors, "tb-head", line);
        var match = button("tb-small", W.ThemeBuilder_MatchPicture);
        match.title = W.ThemeBuilder_MatchPictureTip;
        match.addEventListener("click", function () { call(v, "Match_Click"); });
        function on() { match.disabled = d.MatchButtonEnabled !== true; }
        on();
        src.watch(d, "MatchButtonEnabled", on);
        line.appendChild(match);
    }

    // One color's row, as BuildColorRows makes it (180-210): a SettingRow
    // at least 44 tall, the color's DialogLabel with its tip, then the
    // swatch and the box, centered. The swatch is a ToggleButton with 4
    // around and 8 after it, its tip and its spoken name the box's, holding
    // the chip, 22 square with corners of 5 and a hairline in
    // SteelLineBrush, filled with the color (186-195 and 212-218). A click
    // on it goes to the box, whose Checked opens the picker on the color
    // and whose Unchecked closes it (199-200, 251-264). The box is
    // DialogTextBox 116 wide that takes at most 7 (196), whose text goes to
    // the box as it is typed and takes the color once it reads as one
    // (201, OnHexChanged 230-234), and whose leaving writes the color back
    // into it in its own form (202, WriteHex 220-228).
    function colorRow(v, Kit, index) {
        var d = v.obj, src = v.src;
        var row = Kit.settingRow({ minHeight: 44 });
        var words = label("");
        var end = h("span", "tb-color-end");
        var swatch = button("tb-swatch", null);
        var chip = el("span", "tb-chip", null, swatch);
        chip.setAttribute("aria-hidden", "true");
        swatch.addEventListener("click", function () {
            if (shown === v && src.has(d, "Swatch_Click")) src.invoke(d, "Swatch_Click", { Index: index });
        });
        var input = Kit.keyboardRing(src, h("input", "text-box tb-hex"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        function at() { return list(d.ColorRowsRows)[index] || null; }
        var answered = liveText(src, input, function (t) {
            if (shown === v && src.has(d, "Hex_TextChanged")) src.invoke(d, "Hex_TextChanged", { Index: index, Text: t });
        }, function () { var r = at(); return r ? str(r.HexText) : ""; });
        input.addEventListener("blur", function () {
            if (shown === v && src.has(d, "Hex_LostFocus")) src.invoke(d, "Hex_LostFocus", { Index: index });
        });
        end.appendChild(swatch);
        end.appendChild(input);
        row.add(words, end);
        function sync() {
            var r = at();
            row.hidden = !r;
            if (!r) return;
            words.textContent = str(r.Label);
            if (str(r.Tip)) words.title = r.Tip;
            else words.removeAttribute("title");
            swatch.title = str(r.SwatchTip);
            swatch.setAttribute("aria-label", str(r.SwatchName));
            swatch.setAttribute("aria-pressed", r.Picking === true ? "true" : "false");
            chip.style.background = str(r.Chip);
            input.setAttribute("aria-label", str(r.HexName));
            if (typeof r.HexMaxLength === "number" && r.HexMaxLength > 0) input.maxLength = r.HexMaxLength;
            else input.removeAttribute("maxlength");
            answered();
        }
        sync();
        return { row: row, sync: sync };
    }

    // The body (27-128): the name, the base, where the picture comes from,
    // the Steam game search, the picture and its rows, the colors' line,
    // the four colors' rows (ColorRows, 126), and the picker,
    // ColorPickerControl with 6 over it and 4 under, at the left, shown
    // while a swatch is down (127, StartPicking and StopPicking 251-264),
    // drawn as the shared control draws it (pad-kit.js, colorPicker) and
    // bound both ways to the picker's three bytes, whose change runs the
    // dialog's watcher on the picker (126-127, OnPickerChanged 279-284).
    function body(v, Kit) {
        var d = v.obj, src = v.src;
        var stack = h("div", "tb-stack");
        stack.appendChild(nameRow(v, Kit));
        stack.appendChild(baseRow(v, Kit));
        sources(v, stack);
        gameSearch(v, Kit, stack);
        pictureFrame(v, stack);
        pictureRows(v, Kit, stack);
        colorsLine(v, stack);
        var rows = [0, 1, 2, 3].map(function (i) {
            var r = colorRow(v, Kit, i);
            stack.appendChild(r.row);
            return r;
        });
        src.watch(d, "ColorRowsRows", function () { rows.forEach(function (r) { r.sync(); }); });
        var plate = Kit.colorPicker(src, d, ["PickerRed", "PickerGreen", "PickerBlue"]);
        plate.classList.add("tb-plate");
        function plateShown() { plate.hidden = d.PickerVisible !== true; }
        plateShown();
        src.watch(d, "PickerVisible", plateShown);
        stack.appendChild(plate);
        return stack;
    }

    // Save (21-23), and Enter, since it is IsDefault: SaveButton_Click on
    // the box, after the texts typed before it, which went in order. The
    // box writes the theme and lists it, and closes the dialog once it is
    // listed (614-653). A theme opened for editing goes to its own file,
    // and a new one beside the box's program, under its name
    // (model/Transfers.cs, ArmSaveHere).
    function save(v) {
        if (shown !== v || !v.src.has(v.obj, "SaveButton_Click") || v.obj.SaveButtonEnabled !== true) return;
        v.src.invoke(v.obj, "SaveButton_Click");
    }

    // The foot (17-25): Cancel, DialogButton and IsCancel, then Save,
    // DialogPrimaryButton, on while the box says it is.
    function foot(v) {
        var d = v.obj, src = v.src;
        var cancel = button("pr-dlg-button", W.Common_Cancel);
        cancel.addEventListener("click", function () { v.cancel(); });
        var yes = button("ember-primary pr-dlg-button", W.Common_Save);
        yes.addEventListener("click", function () { save(v); });
        function enabled() { yes.disabled = d.SaveButtonEnabled !== true || !src.has(d, "SaveButton_Click"); }
        enabled();
        src.watch(d, "SaveButtonEnabled", enabled);
        v.foot.appendChild(cancel);
        v.foot.appendChild(yes);
    }

    // The dialog opens with the focus in the name box and the name selected
    // (Loaded, 138-141).
    function focusName(v) {
        var name = v.name;
        name.focus({ preventScroll: true });
        name.select();
        v.src.later(0, function () { if (document.activeElement === name) name.select(); });
    }

    function openDialog(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        var src = v.src;
        v.cancel = function () {
            if (shown === v && src.has(d, "Cancel")) src.invoke(d, "Cancel");
        };
        v.enter = function () { save(v); };
        Win.frame(v, str(d.Title), { id: "tb-dlg", cls: "tb-dialog" });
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
        focusName(v);
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // The builder the box holds open for the settings (Main.Settings), from
    // each graph on, as pages/devices-sdl.js follows the settings' other
    // dialogs. A new builder takes the place of the one shown, and none is
    // shown once it goes back to null. The box keeps one open at a time,
    // since the builder's own opener cancels the settings' other dialogs
    // first (ThemeBuilder.cs, ShowBuilder).
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, holdSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (holdSrc) holdSrc.close();
            holdSrc = null;
            closeDialog(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var settings = null;
            function sync() {
                var d = settings ? known(settings.ThemeBuilderDialog) : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            function follows() {
                if (holdSrc) holdSrc.close();
                holdSrc = new Kit.Source();
                var main = known(root.Main);
                settings = main ? known(main.Settings) : null;
                if (settings) holdSrc.watch(settings, "ThemeBuilderDialog", sync);
                sync();
            }
            rootSrc.watch(root, "Main", follows);
            follows();
        });
    }

    follow();
})(window);
