// The colorway picker in the corner of a controller's picture, 3D and 2D,
// with the reset beside it and the menu that makes, adds, edits, renames,
// copies and removes a colorway of the user's own (ColorwayMenu.xaml and its
// code, which both views share).
//
// A pick goes to the pad's store through the box, whose change brings the
// view round with it (viewer3d.js, ensureModel). The box keeps the user's
// files, asks before it takes one off the list, and writes the copy that
// this computer saves (model/PageRoot.Shells.cs).
//
// BoxShellPicker.create({ pad }) gives { el, note, show(look),
// takeDrops(el) }. pad() is the pad the view shows, and show takes the
// family's list with the one drawn (viewer3d.js, appearanceOf, and for2D
// here), or null for a family with no list. note is the line of text the view
// puts under its corner's buttons. Files dropped on el, the picture, are
// added.
(function (global) {
    "use strict";

    // PadForge's words (Resources/Strings/Strings.resx, line by key).
    var W = BoxWords({
        Common_Remove: "Remove", // 66
        Common_Rename: "Rename", // 74
        Common_More: "More", // 79
        Settings_ThemeSaveCopy: "Save a Copy\u2026", // 1163
        Colorway_New: "New Colorway\u2026", // 1178
        Colorway_NewTip: "Build a colorway from your own colors and pictures.", // 1179
        Colorway_Add: "Add Colorway\u2026", // 1180
        Colorway_AddTip: "List a colorway file. You can also drop one on the picture. PadForge reads it where it is and copies nothing.", // 1181
        Colorway_Edit: "Edit Colorway", // 1182
        Colorway_SaveCopyTip: "Write the picked colorway to a file you can change or share.", // 1183
        Colorway_GroupEditions: "Special Editions", // 1184
        Colorway_GroupYours: "Your Colorways", // 1185
        Colorway_Standard: "Standard", // 1186
        Colorway_In3DOnly: "3D view only", // 1187
        Colorway_FaultNote_Format: "\u201C{0}\u201D can\u2019t be shown now.", // 1190
        ThemeBuilder_Colors: "Colors", // 1212
        Pad_Colorway: "Colorway" // 4154
    });

    var SVG_NS = "http://www.w3.org/2000/svg";
    var SHELL_FILE = /\.pfshell$/i;
    // The headings in the order they stand (ColorwayGroup, ColorwayChoices.cs
    // 14).
    var KINDS = ["Colors", "Editions", "Yours"];

    function model() { return global.padforge && global.padforge.model; }
    function offers(obj, name) { return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(name) >= 0; }
    function tag(name, cls, text) {
        var e = document.createElement(name);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function button(cls) {
        var b = tag("button", "ui-button " + cls);
        b.type = "button";
        return b;
    }
    function refresh(select) { if (global.BoxUI && global.BoxUI.refresh) global.BoxUI.refresh(select); }

    // The three dots of the page's More buttons (PadPage.xaml 2573-2575),
    // which this menu's button has as well (ColorwayMenu.xaml).
    function dots() {
        var svg = document.createElementNS(SVG_NS, "svg"), path = document.createElementNS(SVG_NS, "path");
        svg.setAttribute("class", "pad-more-dots");
        svg.setAttribute("viewBox", "0 0 16.2 3.2");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        path.setAttribute("d", [0, 6.5, 13].map(function (x) {
            return "M" + x + ",1.6 a1.6,1.6 0 1 0 3.2,0 a1.6,1.6 0 1 0 -3.2,0";
        }).join(" "));
        svg.appendChild(path);
        return svg;
    }

    // The words of the heading a colorway stands under (ColorwayChoice.Group).
    function groupOf(a) {
        return a.group || (a.kind === "Yours" ? W.Colorway_GroupYours : a.kind === "Editions" ? W.Colorway_GroupEditions : W.ThemeBuilder_Colors);
    }
    function kindOf(a) { return Math.max(0, KINDS.indexOf(a.kind)); }

    // What stands under the picker for a colorway that cannot be shown now, or
    // null (FaultNote, ColorwayMenu.xaml.cs).
    function faultNote(a) {
        return a && a.fault ? W.Colorway_FaultNote_Format.replace("{0}", function () { return a.name; }) + " " + a.fault : null;
    }

    // Where the controller's own look stands in a list, which a pad wears
    // without a choice and the reset leads back to.
    function ownIn(list) { return Math.max(0, list.findIndex(function (a) { return a.own; })); }

    // Whether a line stands before another one (InOrder, ColorwayChoices.cs):
    // by their headings, and under one heading by their names from A to Z,
    // where signs do not count and a number counts as a number.
    var byName = new Intl.Collator(undefined, { numeric: true, sensitivity: "accent" });
    function before(a, b) {
        function bare(s) { return s.replace(/\p{P}/gu, ""); }
        return (kindOf(a) - kindOf(b) || byName.compare(bare(a.name), bare(b.name))) < 0;
    }

    // What the 2D view offers (For2D, ColorwayChoices.cs): the colorways that
    // the folder of its art has, in the box's order, and the one the pad wears
    // when only the 3D view can show it. The line of the one it wears has the
    // id the pad's store holds. Null while the family has no list.
    // The pictures in the list are the 3D view's, and for the DualSense Edge,
    // which its art shows in colors of the DualSense, that one's.
    function for2D(family, folder, appearances) {
        var M3 = global.BoxModel3D, all = M3 ? M3.appearancesOf(family) : [], own = all[ownIn(all)] || null;
        var root = model() && model().root(), shown = root && root.Shells && Array.isArray(root.Shells.Drawn) ? root.Shells.Drawn : [];
        var art = shown.filter(function (f) { return f && f.Folder === folder && Array.isArray(f.Choices); })[0];
        var also = M3 && family === "DualSenseEdge" ? M3.appearancesOf("DualSense") : [];
        function known(of, id) { return of.filter(function (a) { return a.id === id; })[0] || null; }
        var chosen = M3 ? M3.modelAppearanceIn(appearances, family) : null, worn = chosen && global.BoxShell.drawnId(folder, chosen);
        var out = (art ? art.Choices : []).filter(Boolean).map(function (c) {
            var id = worn && String(c.Id) === worn ? chosen : String(c.Id), a = known(all, id), seen = a || (c.IsOwn === true ? own : known(also, id));
            return {
                id: id, name: c.Name == null ? "" : String(c.Name), kind: c.Kind, group: c.Group || null, note: null, tip: c.Tip || null,
                key: seen ? seen.key : null, isFile: false, own: c.IsOwn === true, fault: null, item: a ? a.item : null
            };
        });
        if (!out.length && own) out.push(own);
        if (!out.length) return null;
        var at = chosen ? out.findIndex(function (c) { return c.id === chosen; }) : -1;
        // The look the 3D view gives the controller without a choice can have
        // another id here. It is the one the art shows without one.
        if (chosen && at < 0 && !(own && own.id === chosen)) {
            var other = all.filter(function (a) { return a.id === chosen || a.isFile && a.id.toLowerCase() === chosen.toLowerCase(); })[0];
            if (other) {
                at = out.findIndex(function (c) { return before(other, c); });
                if (at < 0) at = out.length;
                out.splice(at, 0, {
                    id: other.id, name: other.name, kind: other.kind, group: other.group, note: other.fault || W.Colorway_In3DOnly, tip: other.tip,
                    key: other.key, isFile: other.isFile, own: false, fault: other.fault, item: other.item
                });
            }
        }
        return { family: family, list: out, at: at < 0 ? ownIn(out) : at };
    }

    // Letters as the search compares them: neither the case nor an accent
    // counts (Starts, ColorwayChoices.cs).
    function plain(s) { return String(s).normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase(); }
    function isWordPart(c) { return /[\p{L}\p{N}]/u.test(c); }

    function starts(name, typed, anyWord) {
        var n = plain(name);
        if (!anyWord) return n.indexOf(typed) === 0;
        for (var i = 1; i < n.length; i++)
            if (!isWordPart(n[i - 1]) && isWordPart(n[i]) && n.indexOf(typed, i) === i) return true;
        return false;
    }

    // The line a person looks for by typing: the next one from after on whose
    // name starts with the letters, and else the next one with a word that
    // does (Find, ColorwayChoices.cs).
    function find(list, typed, after) {
        var letters = plain(typed).trim();
        if (!letters || !list.length) return -1;
        for (var pass = 0; pass < 2; pass++) {
            for (var step = 0; step < list.length; step++) {
                var i = (Math.max(after, 0) + step) % list.length;
                if (list[i].name && starts(list[i].name, letters, pass === 1)) return i;
            }
        }
        return -1;
    }

    // Whether a drag carries a file. A browser shows a file's name only at
    // the drop.
    function carriesFile(data) {
        if (!data) return false;
        if (data.items && data.items.length) return Array.prototype.some.call(data.items, function (it) { return it.kind === "file"; });
        return Array.prototype.indexOf.call(data.types || [], "Files") >= 0;
    }

    function create(o) {
        var look = null, drawn = null, uploading = false;
        var el = tag("div", "model-colorway");
        el.hidden = true;

        // The picker (ControllerModelView.xaml 67-74), 130 to 240 wide with 8
        // after it. Its open list is 420 high at most, and its lines have a
        // picture, a second line and the colorway's story for a tooltip, while
        // the closed picker shows the name alone (Attach, ColorwayMenu.xaml.cs).
        var select = tag("select");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", W.Pad_Colorway);
        select.setAttribute("data-tip", W.Pad_Colorway);
        select.setAttribute("data-max-drop-height", "420");
        select.setAttribute("data-box-words", "");
        select.style.minWidth = "130px";
        select.style.marginInlineEnd = "8px";
        select.boxItemView = entry;
        select.boxTyped = typed;
        select.boxKey = key;
        select.addEventListener("change", function () { pick(select.selectedIndex); });
        select.addEventListener("dropdownopened", drawPictures);
        select.addEventListener("dropdownclosed", stopPictures);

        // Its reset (75), 4 before and 8 after, picks the controller's own look
        // (ResetAppearance_Click, DialogSettingResets.cs), which changes the
        // pick only when another is picked.
        var reset = button("quiet-reset");
        reset.setAttribute("data-ui", "SettingResetButton");
        reset.setAttribute("data-setting-label", W.Pad_Colorway);
        reset.style.marginBlock = "0";
        reset.style.marginInline = "4px 8px";
        reset.addEventListener("click", function (e) {
            e.stopPropagation();
            var own = look ? ownIn(look.list) : -1;
            if (own < 0 || select.selectedIndex === own) return;
            select.selectedIndex = own;
            refresh(select);
            pick(own);
        });

        // What can be done with a colorway (76).
        var more = button("icon model-shell-more");
        more.title = W.Common_More;
        more.setAttribute("aria-label", W.Common_More + ", " + W.Pad_Colorway);
        more.setAttribute("aria-haspopup", "menu");
        more.setAttribute("aria-expanded", "false");
        more.appendChild(dots());
        more.addEventListener("click", function (e) {
            e.stopPropagation();
            openMenu();
        });
        // A right click and the Menu key open it too.
        more.addEventListener("contextmenu", function (e) {
            e.preventDefault();
            openMenu(global.BoxPadKit.menuPlace(e));
        });

        el.appendChild(select);
        el.appendChild(reset);
        el.appendChild(more);

        // The line of text under the view's buttons, which says why the
        // picked colorway is not the one that shows (ColorwayNote,
        // ControllerModelView.xaml 91-94).
        var note = tag("div", "model-colorway-note");
        note.hidden = true;

        function pad() { return o.pad() || null; }
        function callOn(vm, name, arg) {
            var m = model();
            if (m && offers(vm, name)) m.invoke(vm, name, arg);
        }
        function call(name, arg) { callOn(pad(), name, arg); }
        function picked() { return look ? look.list[look.at] || null : null; }

        // Picker_SelectionChanged. The page builds a model when its bundle has
        // come, which takes seconds, and the picker lists the family the view
        // loads from the moment it asks for it, so a pick is taken for that
        // family while it loads.
        function pick(i) {
            var a = look && i >= 0 ? look.list[i] : null;
            if (a) call("AppearancePicker_SelectionChanged", { family: look.family, id: a.id });
        }

        // PadForge has the menu for every family it has a model of. Here a
        // family takes shells once the box has the files they are laid over,
        // and a box without the shells' calls has none to offer.
        function takesShells() {
            var paint = global.BoxShellPaint;
            return !!(look && paint && paint.base(look.family) && offers(pad(), "AddShell_Click"));
        }

        // ----- the open list ------------------------------------------------

        // The pictures of the open list's lines, by the line's number.
        var pictures = [], drawing = 0;

        // One line: the controller in the colorway, its name, and under it
        // in small letters why it cannot be shown (ColorwayLine).
        function entry(option, i) {
            var a = look ? look.list[i] : null, line = tag("div", "model-look");
            var frame = tag("span", "model-look-picture"), words = tag("div", "model-look-words");
            line.appendChild(frame);
            words.appendChild(tag("div", "model-look-name", option.textContent));
            if (a && a.note) words.appendChild(tag("div", "model-look-note", a.note));
            line.appendChild(words);
            pictures[i] = { frame: frame, key: a && !a.fault ? a.key : null, asked: false };
            return line;
        }

        // The pictures are made while the list is open, one after another
        // (Draw, ColorwayMenu.xaml.cs, and Fill, ColorwayPictures.cs), and
        // kept. The next one is the nearest to the line the user looks at:
        // the picked one as the list opens, and the one in the middle once it
        // is scrolled. A colorway's model comes from the box first, some
        // megabytes of it, so only the lines that show have theirs made, and
        // the others as they are scrolled to.
        function drawPictures() {
            var list = pictures[0] ? pictures[0].frame.closest(".ui-combo-list") : null;
            stopPictures();
            if (!list || !global.BoxModel3D || !global.BoxModel3D.supported()) return;
            var mine = ++drawing, busy = false, looked = Math.max(0, select.selectedIndex);
            function next() {
                if (mine !== drawing || busy) return;
                var room = list.getBoundingClientRect(), p = null, away = Infinity;
                pictures.forEach(function (one, i) {
                    if (!one || !one.key || one.asked || !one.frame.isConnected || Math.abs(i - looked) >= away) return;
                    var r = one.frame.getBoundingClientRect();
                    if (r.bottom <= room.top || r.top >= room.bottom) return;
                    p = one;
                    away = Math.abs(i - looked);
                });
                if (!p) return;
                p.asked = busy = true;
                global.BoxModel3D.small(p.key, function (s) {
                    var img = tag("img");
                    img.alt = "";
                    img.draggable = false;
                    img.src = s.url;
                    p.frame.textContent = "";
                    p.frame.appendChild(img);
                    busy = false;
                    next();
                }, function () {
                    busy = false;
                    next();
                });
            }
            // The lines are of one height but for a few, so the middle of what
            // shows tells the line there near enough (List_ScrollChanged).
            list.addEventListener("scroll", function () {
                if (list.scrollHeight > 0) looked = Math.floor((list.scrollTop + list.clientHeight / 2) / list.scrollHeight * pictures.length);
                next();
            }, { passive: true });
            // The list was made again under the box's new one.
            drawAgain = function () { if (mine === drawing) next(); };
            next();
        }
        var drawAgain = null;
        function stopPictures() {
            drawing++;
            drawAgain = null;
        }

        // Typing goes to the next colorway with a word that starts with the
        // letters, so "fett" finds Boba Fett. The same letter again goes on to
        // the next name with it, and what was typed lapses after a second
        // (Picker_PreviewTextInput and Type, ColorwayMenu.xaml.cs). from is
        // the line that is lit, or the picked one while the list is closed.
        var letters = "", lapse = 0;
        function typed(ch, from) {
            if (!letters && ch === " ") return -1;
            clearTimeout(lapse);
            lapse = setTimeout(function () { letters = ""; }, 1000);
            var again = letters !== "" && Array.prototype.every.call(letters, function (c) { return c.toUpperCase() === ch.toUpperCase(); });
            if (!again) letters += ch;
            var looked = again ? ch : letters;
            return find(look ? look.list : [], looked, looked.length === 1 ? from + 1 : from);
        }

        // Delete on one of the user's files takes it off the list, the lit
        // one while the list is open (Picker_PreviewKeyDown).
        function key(e, at) {
            var a = look ? look.list[at] : null, f = a && a.isFile ? look.family : null;
            if (!f || e.key !== "Delete" || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return null;
            return function () { call("RemoveShell_Click", { family: f, id: a.id }); };
        }

        // ----- the menu -----------------------------------------------------

        // Add: the files go to the box, and their tokens to AddShell_Click,
        // which keeps them beside the box's program, lists them and picks the
        // last one that is for this controller. They are for the pad and the
        // controller that showed when they were asked for or dropped
        // (Add_Click and AddDropped), however long the upload takes.
        function send(files, vm, f) {
            var S = global.BoxShell;
            if (uploading || !S || !vm || !f || !files.length) return;
            uploading = true;
            S.postFiles(files, { title: W.Colorway_Add, buttons: [more] }).then(function (tokens) {
                uploading = false;
                if (tokens.length) callOn(vm, "AddShell_Click", { tokens: tokens, token: tokens[0], family: f });
            });
        }
        function choose() {
            if (uploading) return;
            var input = tag("input"), vm = pad(), f = look ? look.family : null;
            input.type = "file";
            input.accept = ".pfshell";
            input.multiple = true;
            input.addEventListener("change", function () { send(Array.prototype.slice.call(input.files || []), vm, f); });
            input.click();
        }

        // Colorway files dropped on the picture are added as well. While a
        // family takes none, the page refuses the drop (profiles.js,
        // refuseDrops). A view that builds its corner again hands the picture
        // to its new picker.
        function takeDrops(host) {
            var known = !!host.boxColorwayDrops;
            host.boxColorwayDrops = { takes: takesShells, send: function (files) { send(files, pad(), look ? look.family : null); } };
            if (known) return;
            ["dragenter", "dragover"].forEach(function (type) {
                host.addEventListener(type, function (e) {
                    if (!carriesFile(e.dataTransfer) || !host.boxColorwayDrops.takes()) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = "copy";
                });
            });
            host.addEventListener("drop", function (e) {
                if (!carriesFile(e.dataTransfer) || !host.boxColorwayDrops.takes()) return;
                e.preventDefault();
                host.boxColorwayDrops.send(Array.prototype.filter.call(e.dataTransfer.files || [], function (f) { return SHELL_FILE.test(f.name); }));
            });
        }

        // The menu (ColorwayMenu.xaml, SetMenu). Edit, Rename and Remove are
        // for the user's files, and a file that cannot be read can only be
        // removed. Remove has no tooltip here: PadForge's says that the file
        // stays where it is, and the box holds the one copy of it, which goes
        // too. The box asks first. at is where the menu opens, and under its
        // button when it is left out (pad-kit.js, contextMenu).
        function openMenu(at) {
            var Kit = global.BoxPadKit, a = picked();
            if (!Kit || !takesShells() || !a) return;
            var f = look.family, whole = a.isFile && !a.fault, usable = !!(a.item && a.item.Look);
            function run(name, also) {
                return function () {
                    var arg = { family: f, id: a.id };
                    if (also) Object.keys(also).forEach(function (k) { arg[k] = also[k]; });
                    call(name, arg);
                };
            }
            Kit.contextMenu(more, [
                { words: W.Colorway_New, tip: W.Colorway_NewTip, enabled: offers(pad(), "NewShell_Click"), run: run("NewShell_Click") },
                { words: W.Colorway_Add, tip: W.Colorway_AddTip, enabled: true, run: choose },
                Kit.MENU_SEPARATOR,
                { words: W.Colorway_Edit, enabled: whole, run: run("EditShell_Click", { atName: false }) },
                { words: W.Common_Rename, enabled: whole, run: run("EditShell_Click", { atName: true }) },
                { words: W.Settings_ThemeSaveCopy, tip: W.Colorway_SaveCopyTip, enabled: usable, run: run("SaveShellCopy_Click") },
                { words: W.Common_Remove, enabled: a.isFile, run: run("RemoveShell_Click") }
            ], at);
        }

        // Show (ColorwayMenu.xaml.cs): the family's colorways under their
        // headings, which one kind alone goes without, with the one that is
        // drawn picked. The list is made again only when it changed, so an
        // open one stays open while the pad's other values come in.
        function show(now) {
            look = now;
            var list = look ? look.list : [], shells = takesShells();
            el.hidden = !shells && list.length < 2;
            more.hidden = !shells;
            // The 2D view names a colorway it cannot show.
            var at = el.hidden ? null : list[look.at], why = at ? faultNote(at) || at.note || "" : "";
            if (note.textContent !== why) note.textContent = why;
            note.hidden = !why;
            if (el.hidden) {
                drawn = null;
                return;
            }
            var made = JSON.stringify(list.map(function (a) { return [a.name, groupOf(a), a.note, a.tip, a.key]; }));
            var same = made === drawn;
            if (same && select.selectedIndex === look.at) return;
            if (!same) {
                drawn = made;
                fill(list);
            }
            select.selectedIndex = look.at;
            refresh(select);
            if (!same && drawAgain) drawAgain();
        }

        function fill(list) {
            var grouped = list.some(function (a) { return kindOf(a) !== kindOf(list[0]); }), into = select, kind = -1;
            select.textContent = "";
            pictures = [];
            list.forEach(function (a, i) {
                if (grouped && kindOf(a) !== kind) {
                    kind = kindOf(a);
                    into = tag("optgroup");
                    into.label = groupOf(a);
                    select.appendChild(into);
                }
                var opt = tag("option", null, a.name);
                opt.value = String(i) + "|" + (a.key || "");
                if (a.tip) opt.title = a.tip;
                into.appendChild(opt);
            });
        }

        return { el: el, note: note, show: show, takeDrops: takeDrops };
    }

    global.BoxShellPicker = { create: create, for2D: for2D };
})(window);
