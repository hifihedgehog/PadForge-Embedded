// Pick a Sound: PadForge's PickSoundDialog (Views/PickSoundDialog.xaml and
// PickSoundDialog.xaml.cs, bb59658c8) as the box holds it open for a pad,
// and the computer's file picker behind the Play Sound step's Browse...
// (PadPage.xaml 15576-15577, PadPage.xaml.cs 2943-3032). The box runs
// PadForge's handlers (model/PageRoot.PickSound.cs).
// BrowseSoundFile_Click on the pad opens the window when an added package
// lists a sound, and the pad's PickSoundDialog then holds it until it
// closes, when it goes back to null (model/PickSound.cs). The page draws the
// window from the members the box sends and sends each click as a call
// with the row the page picked.
//
// Where PadForge opens its file dialog, the page opens the computer's file
// picker in the same press and posts the file to /transfer/ marked for an
// open dialog, and the box answers the dialog with it.
// PadForge closes the window before its file dialog opens. Here
// the window stays drawn under the picker until the box closes it: Browse
// Files sends its call once the file has reached the box, or once the
// picker was closed without one.
//
// BoxDialogWindow (pages/profiles.js) draws the window, as it draws the
// profile's dialogs. While the window is open the box refuses every set and
// call outside it.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the window's markup names, and the step file dialog's
    // filter, whose first kinds the computer's picker offers.
    var SW = BoxWords({
        PickSound_Title: "Pick a Sound", // 4539
        PickSound_Subtitle: "The sound plays through the controller" + String.fromCharCode(0x2019) + "s speaker, or the PC"
            + String.fromCharCode(0x2019) + "s when it has none.", // 4540
        Macro_Sound_BrowseFiles: "Browse Files" + String.fromCharCode(0x2026), // 4538
        Common_Cancel: "Cancel", // 63
        PickSound_Use: "Use Sound", // 4541
        FileDialog_SoundFileFilter: "Audio files and sound packages|*.wav;*.mp3;*.m4a;*.aac;*.wma;*.flac;*.pfsounds|"
            + "Sound packages (*.pfsounds)|*.pfsounds|All Files (*.*)|*.*" // 3635
    });

    // Play (PickSoundDialog.xaml 61): a triangle 14 square, filled in the
    // button's color.
    var PLAY = "M 4.1,2.6 L 4.1,11.4 L 11.1,7 Z";
    var NS = "http://www.w3.org/2000/svg";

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
    function offers(obj, call) {
        return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(call) >= 0 && !!model();
    }

    // Whether a key was the input the page took last, which InitialFocus
    // reads (Common/InitialFocus.cs 34-48, KeyboardNavigation.cs 809-812):
    // a key going down or up makes it the keyboard, a mouse button or the
    // wheel the mouse. The page follows its input from the start, since the
    // key that opens the window comes before the window.
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    // -- The file picker --

    // The kinds the step's file dialog offers first, sounds and sound
    // packages (FileDialog_SoundFileFilter's first filter), as the
    // picker's accept list. The browser's picker offers every file after
    // them, as the dialog's All Files does, and the box keeps a file of
    // these kinds only, since it keeps it beside its program
    // (model/PageRoot.PickSound.cs, SoundFileKinds).
    function accept() {
        var groups = SW.FileDialog_SoundFileFilter.split("|");
        return (groups[1] || "").split(";").map(function (p) { return p.trim(); })
            .filter(function (p) { return p.indexOf("*.") === 0 && p.length > 2; })
            .map(function (p) { return p.substring(1); }).join(",");
    }

    // A file on its way to the box. PadForge's file dialog holds the window
    // until it closes, so a press waits for the file before it.
    var posting = false;

    // Opens the computer's file picker for one file and posts it to
    // /transfer/ marked for an open dialog. done(token) runs once the box
    // holds it, and done(null) when the picker closed with no file or the
    // box took none.
    function chooseFile(done) {
        if (posting) return;
        var input = h("input"), over = false;
        input.type = "file";
        input.accept = accept();
        function end(token) {
            if (over) return;
            over = true;
            done(token);
        }
        input.addEventListener("cancel", function () { end(null); });
        input.addEventListener("change", function () {
            var file = input.files && input.files[0];
            if (!file) {
                end(null);
                return;
            }
            posting = true;
            global.fetch("/transfer/", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: { "X-PadForge-File": encodeURIComponent(file.name), "X-PadForge-Open": "1" },
                body: file
            }).then(function (r) {
                return r.status === 200 ? r.json() : null;
            }).then(function (answer) {
                return answer && typeof answer.token === "string" ? answer.token : null;
            }, function () { return null; }).then(function (token) {
                posting = false;
                end(token);
            });
        });
        input.click();
    }

    // Browse... on a Play Sound step: BrowseSoundFile_Click on the pad with
    // the step. The window opens when an added package lists a sound
    // (PackageSoundsOffered on the root, PadPage.xaml.cs 2952-2964), and
    // the call needs no file. Else the handler reaches the file dialog, so
    // the press opens the computer's picker first and the call carries the
    // file. A picker closed with no file sends nothing, as a canceled file
    // dialog changes nothing (3003).
    function browse(pad, step) {
        var m = model(), root = m && m.root ? m.root() : null;
        if (!known(pad) || !known(step) || !offers(pad, "BrowseSoundFile_Click")) return;
        if (root && root.PackageSoundsOffered === true) {
            m.invoke(pad, "BrowseSoundFile_Click", { $ref: step.$id });
            return;
        }
        chooseFile(function (token) {
            var now = model();
            if (token && now) now.invoke(pad, "BrowseSoundFile_Click", { $ref: step.$id, token: token });
        });
    }

    // -- The window --

    // The window drawn now, or null.
    var shown = null;

    // The rows in the box's order, each with its index there.
    function rowsOf(v) {
        var out = [];
        list(v.obj.SoundListItems).forEach(function (item, index) {
            if (known(item)) out.push({ item: item, index: index, node: null, play: null });
        });
        return out;
    }

    // A row (SoundRow, 20-27, on DialogPickListItem, Dialogs.xaml 297-314
    // and 361-363): 46 tall at the least, 12 at its sides and 6 over and
    // under, a line over it but the first, the row-hover fill under the
    // pointer and the picked fill on the picked row, whose words are
    // SemiBold. In it (48-71): Play, DialogIconButton (Dialogs.xaml 89-92),
    // the quiet reset in the secondary text, named and tipped by the row's
    // PlayName, then 12 after it the Name, cut short with an ellipsis, and
    // 12 after that the Package at 13 in the tertiary text, never bold. A
    // screen reader reads the row by its Name (21).
    function rowNode(v, row) {
        var node = row.node = h("div", "pr-cf-row ps-row");
        node.setAttribute("role", "option");
        node.setAttribute("aria-selected", "false");
        node.setAttribute("aria-label", str(row.item.Name));
        node.tabIndex = -1;
        var play = row.play = button("quiet-reset ps-play");
        play.title = str(row.item.PlayName);
        play.setAttribute("aria-label", str(row.item.PlayName));
        var s = document.createElementNS(NS, "svg");
        s.setAttribute("width", "14");
        s.setAttribute("height", "14");
        s.setAttribute("viewBox", "0 0 14 14");
        s.setAttribute("aria-hidden", "true");
        s.setAttribute("focusable", "false");
        var p = document.createElementNS(NS, "path");
        p.setAttribute("d", PLAY);
        p.setAttribute("fill", "currentColor");
        s.appendChild(p);
        play.appendChild(s);
        play.addEventListener("click", function () {
            if (shown === v && offers(v.obj, "Play_Click")) model().invoke(v.obj, "Play_Click", { index: row.index });
        });
        node.appendChild(play);
        el("span", "ps-name", str(row.item.Name), node);
        el("span", "ps-package", str(row.item.Package), node);
        return node;
    }

    // The picked row, one at most (SelectionMode Single, 44).
    function pick(v, row) {
        v.sel = row ? row.index : -1;
        v.rows.forEach(function (r) { r.node.setAttribute("aria-selected", r === row ? "true" : "false"); });
    }

    // The list's one stop for Tab (TabNavigation Once, ListBox.cs 62): the
    // row that had the focus last, the picked one at first. A row is a
    // group of its own for Tab (TabNavigation Local, ListBoxItem.cs 46), so
    // Tab goes from the row to its Play and then past the list. Another
    // row's Play takes no Tab.
    function stop(v, row) {
        v.stop = row;
        v.rows.forEach(function (r) {
            r.node.tabIndex = r === row ? 0 : -1;
            r.play.tabIndex = r === row ? 0 : -1;
        });
    }

    function rowOf(v, target) {
        for (var i = 0; i < v.rows.length; i++) if (v.rows[i].node.contains(target)) return v.rows[i];
        return null;
    }

    // BringIntoView, which a row runs as it takes the keyboard focus
    // (FrameworkElement.cs 5378-5384).
    function bring(row) {
        row.node.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    // FocusItem as ListBox runs it (ListBox.cs 898-932 and 965-976): the
    // focus to the row, which brings it into view, and the row picked
    // unless Control is down.
    function go(v, row, ctrl) {
        stop(v, row);
        row.node.focus({ preventScroll: true });
        bring(row);
        if (!ctrl) pick(v, row);
    }

    // The last row whole in the list's view going down, or the first going
    // up (GetFirstItemOnCurrentPage, ItemsControl.cs 2747-2853).
    function edge(v, down) {
        var view = v.list.getBoundingClientRect(), last = null;
        for (var i = 0; i < v.rows.length; i++) {
            var r = v.rows[i].node.getBoundingClientRect();
            if (r.top < view.top - 0.5 || r.bottom > view.bottom + 0.5) continue;
            if (!down) return v.rows[i];
            last = v.rows[i];
        }
        return last;
    }

    // Page Up and Page Down (NavigateByPage, ItemsControl.cs 2193-2323).
    function page(v, row, down) {
        bring(row);
        var to = edge(v, down);
        if (to === row) {
            var before = v.list.scrollTop;
            v.list.scrollTop = before + (down ? v.list.clientHeight : -v.list.clientHeight);
            if (v.list.scrollTop !== before) to = edge(v, down);
        }
        return to || row;
    }

    // TextSearch (wpf TextSearch.cs 179-256 and 367-490), which ListBox
    // turns on (ListBox.cs 65) and ItemsControl runs on each character
    // typed on a row (ItemsControl.cs 1640-1658), Space too while a search
    // is held (ListBox.cs 410-422). The search starts at the last match
    // while one is held, else at the first row, goes round the list once,
    // and takes the first row whose words start with what was typed, in any
    // case. A repeated character that matches nothing longer goes on to the
    // next row that starts with what was typed before it. A match goes to
    // its row as a key does, which picks it (NavigateToItem, ListBox.cs
    // 898-932), and is held for twice the double-click time (692-701), 1 s
    // at Windows' default. Backspace takes the last character back while a
    // search is held (ItemsControl.cs 1665-1679, TextSearch.cs 262-283). A
    // row's words for the search are its item's ToString, the Name
    // (PickSoundDialog.xaml.cs 36, TextSearch.cs 563-600).
    // String.Compare with ignoreCase in the current culture (TextSearch.cs
    // 202), as the shared ComboBox reads a repeated character
    // (controls/controls.js).
    var anyCase = new Intl.Collator(undefined, { sensitivity: "accent" });

    function searchReset(s) {
        global.clearTimeout(s.timer);
        s.held = false;
        s.prefix = "";
        s.chars = [];
        s.at = -1;
    }
    function searchHold(s) {
        global.clearTimeout(s.timer);
        s.timer = global.setTimeout(function () { searchReset(s); }, 1000);
    }
    function searchFor(v, ch) {
        var s = v.search, rows = v.rows, count = rows.length, starts = UI && UI.prefixLength;
        if (!starts || !count) return;
        var start = s.held ? s.at : 0;
        var prior = s.chars[s.chars.length - 1];
        var repeated = prior !== undefined && anyCase.compare(prior, ch) === 0;
        var prefix = s.prefix, next = prefix + ch, found = -1, fallback = -1, first = true;
        for (var i = start; i < count; ) {
            var words = str(rows[i].item.Name);
            if (starts(words, next) >= 0) {
                found = i;
                break;
            }
            // The fallback skips the row the search starts at.
            if (repeated) {
                if (!first && prefix !== "") {
                    if (fallback < 0 && starts(words, prefix) >= 0) fallback = i;
                } else {
                    first = false;
                }
            }
            if (++i >= count) i = 0;
            if (i === start) break;
        }
        var used = found >= 0;
        if (!used) found = fallback;
        if (found >= 0) {
            if (!s.held || found !== start) {
                go(v, rows[found], false);
                s.at = found;
            }
            if (used) {
                s.prefix = next;
                s.chars.push(ch);
            }
            s.held = true;
        }
        if (s.held) searchHold(s);
    }

    // SoundList's keys on a row (OnKeyDown, ListBox.cs 300-480), as Copy
    // From's list takes them (pages/profiles.js, cfKeys): Up and Down a
    // row, Home and End the ends, Page Up and Page Down a page, Space picks
    // the row with the focus, and Control moves the focus alone. A key on
    // a row's Play is the button's.
    function keys(v) {
        v.search = { held: false, prefix: "", chars: [], at: -1, timer: 0 };
        v.list.addEventListener("keydown", function (e) {
            var row = rowOf(v, e.target);
            if (!row || e.target !== row.node || e.altKey || e.metaKey || e.isComposing) return;
            var s = v.search;
            if (e.key === "Backspace") {
                if (s.held && s.chars.length) {
                    var last = s.chars.pop();
                    s.prefix = s.prefix.substring(0, s.prefix.length - last.length);
                    searchHold(s);
                }
                return;
            }
            if (!e.ctrlKey && Array.from(e.key).length === 1 && (e.key !== " " || s.prefix !== "")) {
                e.preventDefault();
                searchFor(v, e.key);
                return;
            }
            var rows = v.rows, i = rows.indexOf(row), next = null;
            switch (e.key) {
                case "ArrowUp":
                case "ArrowDown":
                    bring(row);
                    next = rows[e.key === "ArrowUp" ? i - 1 : i + 1] || null;
                    if (!next) return;
                    break;
                case "Home": next = rows[0]; break;
                case "End": next = rows[rows.length - 1]; break;
                case "PageUp": next = page(v, row, false); break;
                case "PageDown": next = page(v, row, true); break;
                case " ":
                    e.preventDefault();
                    pick(v, e.ctrlKey && v.sel === row.index ? null : row);
                    return;
                default:
                    return;
            }
            e.preventDefault();
            go(v, next, e.ctrlKey);
        });
        // The theme's focus visual on a row the keyboard brought the focus
        // to (Aero2.NormalColor.xaml 2240-2248, pages/profiles.css).
        v.list.addEventListener("focusin", function (e) {
            var row = rowOf(v, e.target);
            if (!row) return;
            stop(v, row);
            row.node.classList.toggle("kb", keyLast && e.target === row.node);
            if (e.target === row.node) bring(row);
        });
        v.list.addEventListener("focusout", function (e) {
            var row = rowOf(v, e.target);
            if (row) row.node.classList.remove("kb");
        });
    }

    // A press of the left or right button on a row (ListBoxItem.cs
    // 241-274): the row takes the focus and is picked. A press on Play is
    // the button's, which marks the press handled (ButtonBase.cs 413-418),
    // so the row stays as it was. A second press within the double-click
    // time is the list's MouseDoubleClick (Control.cs 28-31 and 555-582),
    // which uses the picked row's sound unless it landed on Play
    // (PickSoundDialog.xaml.cs 96-102).
    function pointer(v) {
        v.listFrame.addEventListener("mousedown", function (e) {
            if (e.button !== 0 && e.button !== 2) return;
            var onPlay = !!e.target.closest(".ps-play");
            var row = rowOf(v, e.target);
            if (row && !onPlay) {
                e.preventDefault();
                stop(v, row);
                row.node.focus({ preventScroll: true });
                bring(row);
                pick(v, row);
            }
            if (e.button === 0 && e.detail === 2 && !onPlay) use(v, "SoundList_MouseDoubleClick");
        });
        v.listFrame.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }

    // Use Sound (37-39), which is IsDefault so Enter runs it too, and the
    // double click (46): the handler on the box with the picked row, which
    // closes the window. With no row picked neither does anything (90-102),
    // so nothing goes.
    function use(v, call) {
        if (shown !== v || v.sel < 0) return;
        if (offers(v.obj, call)) model().invoke(v.obj, call, { index: v.sel });
    }

    // Cancel (35-36), which is IsCancel, so Escape does the same.
    function cancel(v) {
        if (shown === v && offers(v.obj, "Cancel")) model().invoke(v.obj, "Cancel");
    }

    // Browse Files (32-34): the computer's picker, then the window's
    // handler on the box with the file, or with none when the picker
    // closed without one, which closes the window all the same
    // (111-115, PadPage.xaml.cs 2971-2981).
    function browseFiles(v) {
        if (shown !== v || !offers(v.obj, "BrowseButton_Click")) return;
        chooseFile(function (token) {
            if (shown !== v) return;
            model().invoke(v.obj, "BrowseButton_Click", token ? { token: token } : null);
        });
    }

    // The window (1-74): not wide and with no X, its body 18 over its foot
    // (BodyPadding, 9), the list in the body, and Browse Files, Cancel and
    // Use Sound in the foot (30-41). The list sits in DialogList, a box with
    // a line of 1 and corners of 8 on the band's fill that clips what it
    // holds, and scrolls up and down in a view of its own, never sideways,
    // at most 322 tall (43-47, Dialogs.xaml 252-276).
    function openWindow(pad, d, before) {
        var Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        v.pad = pad;
        v.sel = -1;
        v.stop = null;
        v.cancel = function () { cancel(v); };
        v.enter = function () { use(v, "OkButton_Click"); };
        Win.frame(v, SW.PickSound_Title, { id: "ps-dlg", cls: "ps-dialog" });
        Win.subtitle(v, SW.PickSound_Subtitle);

        var frame = v.listFrame = el("div", "pr-cf-list", null, v.body);
        var scroll = v.list = el("div", "pr-cf-scroll", null, frame);
        scroll.setAttribute("role", "listbox");
        scroll.setAttribute("aria-label", SW.PickSound_Title);
        scroll.setAttribute("data-ui", "ScrollViewer");
        v.rows = rowsOf(v);
        var picked = null;
        v.rows.forEach(function (row) {
            scroll.appendChild(rowNode(v, row));
            if (row.index === d.SoundListSelectedIndex) picked = row;
        });
        pick(v, picked);
        if (v.rows.length) stop(v, picked || v.rows[0]);
        keys(v);
        pointer(v);

        // Browse Files leads the foot where the caller allows it (60), on
        // DialogQuietButton (Dialogs.xaml 59-67).
        var browseButton = button("ps-browse", SW.Macro_Sound_BrowseFiles);
        browseButton.hidden = d.BrowseButtonVisible !== true;
        browseButton.addEventListener("click", function () { browseFiles(v); });
        v.foot.appendChild(browseButton);
        var cancelButton = button("pr-dlg-button", SW.Common_Cancel);
        cancelButton.addEventListener("click", function () { cancel(v); });
        v.foot.appendChild(cancelButton);
        var useButton = button("ember-primary pr-dlg-button", SW.PickSound_Use);
        useButton.addEventListener("click", function () { use(v, "OkButton_Click"); });
        v.foot.appendChild(useButton);

        var fromKeyboard = keyLast;
        Win.mount(v);
        Win.run(v);
        if (UI && UI.refresh) UI.refresh(scroll);
        // InitialFocus.First on the list (43): when a key opened the window,
        // the list's row takes the focus, and when the mouse did, nothing
        // does.
        if (fromKeyboard && v.stop && !v.frame.contains(document.activeElement)) v.stop.node.focus({ preventScroll: true });
    }

    function closeWindow(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        if (v.search) searchReset(v.search);
        if (v.list.boxBar && v.list.boxBar.stop) v.list.boxBar.stop();
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The window of the first pad whose PickSoundDialog holds one, from each
    // graph on. The box opens one at a time, since it refuses every other
    // call while one is open. A package's own sounds open a second window
    // in the call that closes the first (PadPage.xaml.cs 3014 and 3026-3032),
    // and the new one takes the old one's place.
    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, padsSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (padsSrc) padsSrc.close();
            padsSrc = null;
            closeWindow(false);
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            function sync() {
                var pad = list(root.Pads).filter(function (p) { return known(p) && known(p.PickSoundDialog); })[0];
                var d = pad ? pad.PickSoundDialog : null;
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeWindow(!d);
                if (d) openWindow(pad, d, before);
            }
            function pads() {
                if (padsSrc) padsSrc.close();
                padsSrc = new Kit.Source();
                list(root.Pads).forEach(function (p) {
                    if (known(p)) padsSrc.watch(p, "PickSoundDialog", sync);
                });
                sync();
            }
            rootSrc.watch(root, "Pads", pads);
            pads();
        });
    }

    global.BoxPickSound = { browse: browse };

    follow();
})(window);
