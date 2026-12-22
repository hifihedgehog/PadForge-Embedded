// The SDL mapping dialog: PadForge's SdlMappingDialog
// (Views/SdlMappingDialog.xaml and SdlMappingDialog.xaml.cs, bb59658c8),
// for Paste SDL Mapping, Find a Mapping and Guess a Layout, as the box
// holds it open for the Devices page's SDL Mapping card, and for Add Rows
// From a File or the Clipboard, as the box holds it open for the Settings
// page's Controller Database row. The card's Paste, Find and Guess open it
// (DevicesPage.xaml.cs 950-977, pages/devices.js,
// model/PageRoot.SdlMapping.cs), and Main.Devices.SdlMappingDialog holds
// it until it closes, when it goes back to null (model/SdlMapping.cs). The
// row's Add Rows opens it (SettingsPage.xaml.cs 314-323, pages/settings.js,
// model/PageRoot.Settings.cs), and Main.Settings.SdlMappingDialog holds it
// the same way (model/DownloadFrom.cs). The box runs the dialog's own
// handlers: the page draws the dialog from the
// members the box sends, sets SearchBoxText and RowBoxText as their boxes
// are typed in, and sends each click as a call. The box answers a set with
// the member's value, and sends every other member a handler changed after
// a set or a call (SdlMapping.cs, Changed).
//
// BoxDialogWindow (pages/profiles.js) draws the window: Wide, with no X
// (IsWide, 9, DialogWindow.cs 29-32). While it is open the box refuses
// every set and call outside it, and the page under it takes no press and
// no focus.
//
// In Add Rows the foot leads with Open a File (OpenFileButton, 26-28,
// SdlMappingDialog.xaml.cs 90-95), which sends a file from this computer
// to the box, for the dialog's file picker to answer with.
//
// This file also draws PadForge's DownloadFromDialog
// (Views/DownloadFromDialog.xaml and DownloadFromDialog.xaml.cs), which
// the Controller Database row's Change opens (SettingsPage.xaml.cs
// 327-332), and which Main.Settings.DownloadFromDialog holds while it is
// open (model/DownloadFrom.cs).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialog's markup names and the box does not send. The
    // title, the primary button's words, the verdict and the lines under it
    // come from the box.
    var W = BoxWords({
        Common_Cancel: "Cancel", // 63
        Common_OK: "OK", // 67
        SdlMappingDialog_OpenFile: "Open a File\u2026", // 6984
        SdlMappingDialog_Search: "Search by name, ID or VID:PID", // 6987
        SdlMappingDialog_FindList: "Rows PadForge carries", // 6988
        SdlMappingDialog_FindNone: "No row matches.", // 6989
        SdlMappingDialog_RowBox: "SDL mapping row", // 6993
        ControllerDatabase_DownloadFromNote: "HTTPS only. From an address that is not the community\u2019s, " +
            "PadForge takes new rows only.", // 7043
        ControllerDatabase_DownloadFromBox: "Address", // 7046
        ControllerDatabase_DownloadFromRule: "PadForge takes an address of up to 2,048 characters that starts with " +
            "https:// and names a host, on the default port, with no user name, password or part after #." // 7047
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

    // Shows e while the box's member says the part it stands for is
    // Visible, and follows it.
    function shownBy(src, d, e, member) {
        function sync() { e.hidden = d[member] !== true; }
        sync();
        src.watch(d, member, sync);
    }

    // Whether a key was the input the page took last, which PadForge reads
    // as KeyboardPopup.FromKeyboard (Common/KeyboardPopup.cs 27), the
    // InputManager's MostRecentInputDevice: a key going down or up makes it
    // the keyboard, a mouse button or the wheel the mouse (KeyboardDevice.cs
    // 730 and 746, MouseDevice.cs 1721, 1757 and 1765). The page follows its
    // input from the start, since the key that opens the dialog comes
    // before the dialog.
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        global.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    // The dialog drawn now, or null.
    var shown = null;

    // -- Sending the boxes' text --

    // The most a page's message may hold, 64 KB (model/PageServer.cs,
    // MaxPageMessage), less room for the set's other fields.
    var MESSAGE_MOST = 64 * 1024 - 256;
    var encoder = global.TextEncoder ? new global.TextEncoder() : null;

    // Whether a text goes in one set. JSON writes each UTF-16 unit of it in
    // six bytes at the most, a control character spelled out, so a short
    // text always fits and a longer one is measured.
    function fits(text) {
        if (text.length * 6 <= MESSAGE_MOST) return true;
        return !!encoder && encoder.encode(JSON.stringify(text)).length <= MESSAGE_MOST;
    }

    // Sends the box a box's text as it is typed, in order: a set, or, for a
    // text too long for one message, such as a whole gamecontrollerdb.txt
    // pasted into the row box, an upload to /transfer/ as a paste, then
    // SetBoxText with its token. While an upload is on its way the texts
    // typed after it wait, and only the last of each box goes. sent runs
    // once the text has gone, or once the box could not be given it.
    function sendText(v, member, text, sent) {
        v.queue = v.queue.filter(function (job) { return job.member !== member; });
        v.queue.push({ member: member, text: text, sent: sent });
        pump(v);
    }

    // Paste or Apply waits behind the texts typed before it, as WPF runs
    // the click after every TextChanged the keys before it raised, so the
    // box checks the text the person sees.
    function pump(v) {
        while (!v.busy && v.queue.length && shown === v) {
            var job = v.queue.shift();
            if (fits(job.text)) {
                v.src.set(v.obj, job.member, job.text);
                job.sent();
            } else {
                upload(v, job);
            }
        }
        if (!v.busy && !v.queue.length && v.afterSend) {
            var next = v.afterSend;
            v.afterSend = null;
            next();
        }
    }

    function upload(v, job) {
        v.busy = true;
        function done() {
            v.busy = false;
            if (shown !== v) return;
            job.sent();
            pump(v);
        }
        global.fetch("/transfer/", {
            method: "POST",
            credentials: "same-origin",
            cache: "no-store",
            headers: { "X-PadForge-Paste": "1" },
            body: job.text
        }).then(function (r) {
            return r.status === 200 ? r.json() : null;
        }).then(function (answer) {
            if (shown === v && answer && typeof answer.token === "string" && v.src.has(v.obj, "SetBoxText"))
                v.src.invoke(v.obj, "SetBoxText", { member: job.member, token: answer.token });
        }, function () { }).then(done);
    }

    // A box whose text the dialog's TextChanged handler reads as it is
    // typed (Search_TextChanged 284, RowBox_TextChanged 153), as the macro
    // editor's text is (pad-macro-actions.js, liveText): each change of the
    // text goes to the box, an answer to a text still waiting leaves the
    // text alone, the last one puts the caret where WPF puts it after
    // reading the member back (pad-kit.js, textSelection), and a value
    // nobody here wrote replaces the text. The box sends the member once
    // in each flush that follows a set, however often it was raised
    // (Channel.cs, MarkDirty and FlushRound). o.after runs once the text
    // shown may have changed, and o.answered once the box has answered
    // every text sent. Returns whether a text the page sent still waits for
    // the box's answer.
    function liveBox(v, Kit, input, member, o) {
        var d = v.obj, src = v.src, put = Kit.textSelection(src, input), waiting = [], typed = 0;
        function show(text, answer) {
            put(text, answer);
            if (o.after) o.after();
        }
        show(str(d[member]), false);
        input.addEventListener("input", function () {
            var t = input.value, round = ++typed;
            waiting.push(t);
            if (o.after) o.after();
            sendText(v, member, t, function () {
                src.settle(d, member, function (now) {
                    if (round !== typed) return;
                    waiting = [];
                    show(str(now), true);
                });
            });
        });
        src.watch(d, member, function (value) {
            var t = str(value), i = waiting.indexOf(t);
            if (i >= 0) {
                waiting.splice(0, i + 1);
                if (waiting.length) return;
                show(t, true);
            } else {
                waiting = [];
                show(t, false);
            }
            if (o.answered) o.answered();
        });
        return function () { return waiting.length > 0; };
    }

    // -- The buttons --

    // Paste or Apply (31-33), and Enter, since it is IsDefault: the
    // dialog's Primary_Click on the box once the texts typed before it have
    // gone. The box takes the click only while the button is enabled
    // (SdlMapping.cs, Primary), as WPF does.
    function primary(v) {
        if (shown !== v) return;
        v.afterSend = function () {
            if (shown === v && v.src.has(v.obj, "Primary_Click")) v.src.invoke(v.obj, "Primary_Click");
        };
        pump(v);
    }

    // Cancel (29-30), and Escape, since it is IsCancel.
    function cancel(v) {
        if (shown !== v) return;
        v.afterSend = null;
        if (v.src.has(v.obj, "Cancel")) v.src.invoke(v.obj, "Cancel");
    }

    // -- Find's list --

    // Find's rows (FindList, 49-62, and Filter, SdlMappingDialog.xaml.cs
    // 286-293), each a DialogPickListItem (SdlFindRowItem, 19-21, and
    // Dialogs.xaml 297-314 and 344-363): 46 tall at the least, 12 at its
    // sides and 6 over and under, its words in the middle, a line over it
    // but the first, the row-hover fill under the pointer and the picked
    // fill on the picked row, which wins over the hover's. Its words are
    // the Name over the Detail at 13 in the tertiary text, each cut short
    // with an ellipsis (53-61), and a screen reader says its ReadName (20).
    // The list picks one row at a time (SelectionMode Single, 49), and the
    // box holds the pick (FindListSelectedIndex), which the page draws.
    function rowNode(item) {
        var node = h("div", "pr-cf-row sdl-pick");
        node.setAttribute("role", "option");
        node.setAttribute("aria-selected", "false");
        node.setAttribute("aria-label", str(item.ReadName));
        node.tabIndex = -1;
        var words = el("div", "pr-cf-words", null, node);
        el("div", "pr-cf-name", str(item.Name), words);
        el("div", "pr-cf-detail", str(item.Detail), words);
        return node;
    }

    // The rows the box sends, in its order. A row the list held before
    // keeps its node, so the list keeps where it was scrolled to, as the
    // ListBox's panel keeps its offset when its items are replaced
    // (VirtualizingStackPanel.cs 3587-3602).
    function drawRows(v) {
        var d = v.obj, old = v.byId, byId = {}, rows = [];
        list(d.FindListItems).forEach(function (item, index) {
            if (!known(item)) return;
            var node = old[item.$id] || rowNode(item);
            byId[item.$id] = node;
            rows.push({ item: item, index: index, node: node });
        });
        rows.forEach(function (r, i) {
            var at = v.list.children[i];
            if (at !== r.node) v.list.insertBefore(r.node, at || null);
        });
        while (v.list.children.length > rows.length) v.list.removeChild(v.list.lastChild);
        v.rows = rows;
        v.byId = byId;
        v.picks = 0;
        drawPick(v, d.FindListSelectedIndex);
        v.sel = v.drawn;
        var stop = v.stop && rows.indexOf(v.stop) >= 0 ? v.stop : rowAt(v, v.sel) || rows[0] || null;
        if (stop) setStop(v, stop);
        else v.stop = null;
        if (UI && UI.refresh && v.list.boxBar) UI.refresh(v.list);
    }

    function rowAt(v, index) {
        for (var i = 0; i < v.rows.length; i++) if (v.rows[i].index === index) return v.rows[i];
        return null;
    }

    function rowOf(v, target) {
        for (var i = 0; i < v.rows.length; i++) if (v.rows[i].node.contains(target)) return v.rows[i];
        return null;
    }

    // Draws the pick the box holds.
    function drawPick(v, index) {
        v.drawn = typeof index === "number" && rowAt(v, index) ? index : -1;
        v.rows.forEach(function (r) { r.node.setAttribute("aria-selected", r.index === v.drawn ? "true" : "false"); });
    }

    // The list's one tab stop, as the list tabs in once to its row with
    // the focus (KeyboardNavigation.TabNavigation Once, ListBox.cs 61-63):
    // the row that had the focus last, the picked one at first.
    function setStop(v, row) {
        v.stop = row;
        v.rows.forEach(function (r) { r.node.tabIndex = r === row ? 0 : -1; });
    }

    // BringIntoView, which a row runs as it takes the keyboard focus
    // (FrameworkElement.cs 5378-5384), and which the list runs on the row
    // with the focus before a key moves from it (ItemsControl.cs 1886-1905
    // and 2193-2213).
    function showRow(row) {
        row.node.scrollIntoView({ block: "nearest", inline: "nearest" });
    }

    // A pick, or with -1 the pick let go, sent to the box as the list's
    // SelectionChanged would run there (FindList_SelectionChanged and
    // PickFound, 320-327). v.sel is the pick the page expects, which the
    // keys and presses that follow read before the box answers. The pick
    // drawn is the box's, as each answer comes, and once the box would
    // have answered every pick sent (pad-kit.js, settle), v.sel is the
    // box's again. While a search the page typed waits for the box, the
    // list drawn is the one before it and the box's is not, so a pick would
    // land on another row: the page takes none until the box's list has
    // come (searchAnswered).
    function pick(v, index) {
        if (shown !== v || v.searching() || !v.src.has(v.obj, "Select")) return;
        v.sel = index;
        v.picks++;
        v.src.invoke(v.obj, "Select", { index: index });
        v.src.settle(v.obj, "FindListSelectedIndex", function (now) {
            if (--v.picks > 0) return;
            v.picks = 0;
            drawPick(v, now);
            v.sel = v.drawn;
        });
    }

    // FocusItem as ListBox runs it (ListBox.cs 898-932 and 965-976): the
    // focus to the row, which brings it into view, and the row picked
    // unless Control is down.
    function goTo(v, row, ctrl) {
        setStop(v, row);
        row.node.focus({ preventScroll: true });
        showRow(row);
        if (!ctrl && v.sel !== row.index) pick(v, row.index);
    }

    // The last row whole in the list's view going down, or the first going
    // up (GetFirstItemOnCurrentPage, ItemsControl.cs 2747-2853).
    function edgeRow(v, down) {
        var view = v.list.getBoundingClientRect(), edge = null;
        for (var i = 0; i < v.rows.length; i++) {
            var r = v.rows[i].node.getBoundingClientRect();
            if (r.top < view.top - 0.5 || r.bottom > view.bottom + 0.5) continue;
            if (!down) return v.rows[i];
            edge = v.rows[i];
        }
        return edge;
    }

    // Page Up and Page Down (NavigateByPage, ItemsControl.cs 2193-2323):
    // from the row with the focus, brought into view, to the first or the
    // last row on the page. When the focus is there already, the list
    // scrolls a page and the focus goes to the first or the last row on
    // that page.
    function pageRow(v, row, down) {
        showRow(row);
        var edge = edgeRow(v, down);
        if (edge === row) {
            var box = v.list, before = box.scrollTop;
            box.scrollTop = before + (down ? box.clientHeight : -box.clientHeight);
            if (box.scrollTop !== before) edge = edgeRow(v, down);
        }
        return edge || row;
    }

    // The list's text search (TextSearch.TextPath Name, 50, which a ListBox
    // runs, ListBox.cs 65): a letter typed on a row goes to the first row,
    // from the one it matched last, whose Name starts with the letters
    // typed so far, case aside, and round past the end. The same letter
    // again goes on to the next row with the letters before it
    // (DoSearch and FindMatchingPrefix, TextSearch.cs 178-252 and
    // 367-490). Backspace takes the last letter off (254-277,
    // ItemsControl.cs 1666-1679), and the letters go after two of the
    // system's double-click times with no letter (ResetState and TimeOut,
    // 667-702). The page cannot read that time: 1000 is twice Windows'
    // default.
    var SEARCH_RESET_MS = 1000;

    function fold(s) { return s.toLocaleLowerCase(); }

    function resetSearch(t) {
        t.active = false;
        t.prefix = "";
        t.matched = -1;
        t.chars = [];
        t.round++;
    }

    function restartSearchClock(v) {
        var t = v.search, round = ++t.round;
        v.src.later(SEARCH_RESET_MS, function () { if (t.round === round) resetSearch(t); });
    }

    // FindMatchingPrefix (367-490) on the list's rows: the place of the
    // row matched, or -1, and whether the new letter was used.
    function findPrefix(rows, prefix, ch, start, fallback) {
        var count = rows.length, matched = -1, fallbackAt = -1, first = true, used = false;
        if (!count || start >= count) return { index: -1, used: false };
        var want = fold(prefix + ch), was = fold(prefix);
        for (var i = start; i < count;) {
            var name = fold(str(rows[i].item.Name));
            if (name.lastIndexOf(want, 0) === 0) {
                used = true;
                matched = i;
                break;
            }
            if (fallback) {
                if (!first && prefix !== "") {
                    if (fallbackAt === -1 && name.lastIndexOf(was, 0) === 0) fallbackAt = i;
                } else {
                    first = false;
                }
            }
            i++;
            if (i >= count) i = 0;
            if (i === start) break;
        }
        if (matched === -1 && fallbackAt !== -1) matched = fallbackAt;
        return { index: matched, used: used };
    }

    // DoSearch (178-252). A match goes to its row as NavigateToItem does,
    // and picks it unless Control is down (ListBox.cs 898-932).
    function typeSearch(v, ch, ctrl) {
        var t = v.search, rows = v.rows;
        var start = t.active ? t.matched : 0;
        var repeated = t.chars.length > 0 && fold(t.chars[t.chars.length - 1]) === fold(ch);
        var found = findPrefix(rows, t.prefix, ch, start, repeated);
        if (found.index !== -1) {
            if (!t.active || found.index !== start) {
                goTo(v, rows[found.index], ctrl);
                t.matched = found.index;
            }
            if (found.used) {
                t.prefix += ch;
                t.chars.push(ch);
            }
            t.active = true;
        }
        if (t.active) restartSearchClock(v);
    }

    // The letter a key types, or null: one character, with no Control,
    // Alt or Windows key, or with Control and Alt together, which is AltGr.
    function typed(e) {
        if (e.isComposing || e.metaKey || e.ctrlKey !== e.altKey) return null;
        var k = e.key;
        return typeof k === "string" && k.length > 0 && Array.from(k).length === 1 ? k : null;
    }

    // FindList's keys (OnKeyDown, ListBox.cs 300-480). Up and Down go a row
    // and stop at the ends, as the list keeps its arrows inside
    // (KeyboardNavigation.DirectionalNavigation Contained, 61-63). Home and
    // End go to the first and the last row, and Page Up and Page Down go a
    // page. Each brings the row with the focus into view first. With
    // Control the keys move the focus alone. Space picks the row with the
    // focus, and with Control lets a picked one go (MakeToggleSelection,
    // 801-808), unless letters of a search have been typed, when a Space
    // with no other key joins them (412-423). Enter is left to Apply, as
    // the list does not take it (AcceptsReturn, 392-398). Keys with Alt
    // alone reach the list as system keys, which it leaves.
    function listKeys(v) {
        v.list.addEventListener("keydown", function (e) {
            var row = rowOf(v, e.target);
            if (!row || e.isComposing) return;
            if (e.key === "Backspace") {
                var t = v.search;
                if (t.active && t.chars.length) {
                    var last = t.chars.pop();
                    t.prefix = t.prefix.substring(0, t.prefix.length - last.length);
                    restartSearchClock(v);
                }
                return;
            }
            var rows = v.rows, i = rows.indexOf(row), next = null;
            if (e.key === " ") {
                if (e.metaKey || (e.altKey && !e.ctrlKey)) return;
                e.preventDefault();
                if (!e.ctrlKey && !e.altKey && !e.shiftKey && v.search.prefix !== "") {
                    typeSearch(v, " ", false);
                    return;
                }
                if (e.ctrlKey) pick(v, v.sel === row.index ? -1 : row.index);
                else if (v.sel !== row.index) pick(v, row.index);
                return;
            }
            var ch = typed(e);
            if (ch !== null) {
                e.preventDefault();
                typeSearch(v, ch, e.ctrlKey);
                return;
            }
            if (e.altKey || e.metaKey) return;
            switch (e.key) {
                case "ArrowUp":
                case "ArrowDown":
                    showRow(row);
                    next = rows[e.key === "ArrowUp" ? i - 1 : i + 1] || null;
                    if (!next) {
                        e.preventDefault();
                        return;
                    }
                    break;
                case "Home": next = rows[0]; break;
                case "End": next = rows[rows.length - 1]; break;
                case "PageUp": next = pageRow(v, row, false); break;
                case "PageDown": next = pageRow(v, row, true); break;
                default:
                    return;
            }
            e.preventDefault();
            goTo(v, next, e.ctrlKey);
        });
        // The theme's focus visual on a row (Aero2.NormalColor.xaml
        // 2240-2248, as on Copy From's list) while the keyboard brought the
        // focus there, or once Alt goes down (FrameworkElement.cs 5344-5366,
        // KeyboardNavigation.cs 832-847).
        v.list.addEventListener("focusin", function (e) {
            var row = rowOf(v, e.target);
            if (!row) return;
            setStop(v, row);
            row.node.classList.toggle("kb", keyLast);
            showRow(row);
        });
        v.list.addEventListener("focusout", function (e) {
            var row = rowOf(v, e.target);
            if (row) row.node.classList.remove("kb");
        });
        v.list.addEventListener("keydown", function (e) {
            var row = rowOf(v, e.target);
            if (row && (e.key === "Alt" || e.key === "AltGraph")) row.node.classList.add("kb");
        });
    }

    // A press of the left or right button on a row (ListBoxItem.cs
    // 241-274, NotifyListItemClicked, ListBox.cs 691-716): the row takes
    // the focus and is picked, or with Control let go when it was picked.
    // Held, the left button picks each row it passes over, as the list
    // holds the mouse (NotifyListItemMouseDragged, 761-767). The second
    // press of a left double click on a row is the list's MouseDoubleClick
    // (Control.cs 28-31 and 555-582), which the list raises after the row
    // took the press, and which applies the row when the press left it
    // picked (FindList_MouseDoubleClick and PicksARow, 329-347). The
    // browser's own menu stays off the list, which has none.
    function listPointer(v) {
        v.listFrame.addEventListener("mousedown", function (e) {
            if (e.button !== 0 && e.button !== 2) return;
            var row = rowOf(v, e.target);
            if (!row) return;
            e.preventDefault();
            if (v.searching()) return;
            setStop(v, row);
            row.node.focus({ preventScroll: true });
            showRow(row);
            if (v.sel !== row.index) pick(v, row.index);
            else if (e.ctrlKey) pick(v, -1);
            if (e.button !== 0) return;
            v.pressing = true;
            if (e.detail === 2 && v.sel === row.index && v.src.has(v.obj, "FindList_MouseDoubleClick"))
                v.src.invoke(v.obj, "FindList_MouseDoubleClick", { index: row.index });
        });
        v.list.addEventListener("mouseover", function (e) {
            if (!v.pressing) return;
            var row = rowOf(v, e.target);
            if (!row || document.activeElement === row.node) return;
            goTo(v, row, e.ctrlKey);
        });
        v.src.listen(document, "mouseup", function (e) { if (e.button === 0) v.pressing = false; }, true);
        v.listFrame.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    }

    // -- The dialog --

    // The search box (41-44): DialogTextBox (Dialogs.xaml 164-170), 34
    // tall at the least, 10 at its sides and the text view's 2, corners 6,
    // with no clear button, the search's words its placeholder and its
    // name.
    function searchBox(v, Kit) {
        var input = v.searchBox = Kit.keyboardRing(v.src, h("input", "text-box sdl-search"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.placeholder = W.SdlMappingDialog_Search;
        input.setAttribute("aria-label", W.SdlMappingDialog_Search);
        var typing = liveBox(v, Kit, input, "SearchBoxText", { answered: function () { searchAnswered(v); } });
        v.searching = function () { return typing() || v.listWait; };
        return input;
    }

    // After the box answers the search typed last, the list the search made
    // comes in messages of its own: the box sends the text first, then each
    // member the dialog raised, in its order, the rows before the pick
    // (Channel.cs, Set and FlushRound, SdlMapping.cs, PageMembers and
    // Changed). The list takes no pick until the pick's member comes: in
    // the same flush when the search moved the pick, or else as the box's
    // answer to a reread of it, which comes after the flush. Once the box
    // would have answered it (pad-kit.js, settle), the list takes picks
    // again.
    function searchAnswered(v) {
        var M = model(), round = ++v.listRound;
        v.listWait = true;
        if (M) M.reread(v.obj, "FindListSelectedIndex");
        v.src.settle(v.obj, "FindListSelectedIndex", function () {
            if (v.listRound === round) v.listWait = false;
        });
    }

    // The row box grows with its text from 64 to 220 tall (MinHeight and
    // MaxHeight, 70), as its StackPanel gives it the height it asks for,
    // and scrolls past that.
    function grow(input) {
        if (!input.isConnected) return;
        var top = input.scrollTop;
        input.style.height = "auto";
        var cs = global.getComputedStyle(input);
        var edges = parseFloat(cs.borderTopWidth) + parseFloat(cs.borderBottomWidth);
        input.style.height = Math.max(64, Math.min(220, input.scrollHeight + edges)) + "px";
        input.scrollTop = top;
    }

    // The row box (69-73): DialogTextBox taking Enter as a new line
    // (AcceptsReturn, which the dialog's Enter leaves to it, pages/profiles.js
    // dialogKeys) and wrapping, padded 10,8 with the text view's 2 at its
    // sides, its text at its top, named by the row box's words. WPF-UI's
    // text box draws no scroll bar (DefaultTextBoxScrollViewerStyle.xaml
    // 4-23, wpfui TextBox.xaml 157-166).
    function rowBox(v, Kit) {
        var input = v.rowBox = Kit.keyboardRing(v.src, h("textarea", "text-box sdl-rowbox"));
        input.rows = 1;
        input.spellcheck = false;
        input.setAttribute("autocomplete", "off");
        input.setAttribute("data-accepts-return", "");
        input.setAttribute("aria-label", W.SdlMappingDialog_RowBox);
        liveBox(v, Kit, input, "RowBoxText", { after: function () { grow(input); } });
        return input;
    }

    // The body (37-85), padded 24,14,24,18 (BodyPadding, 9): Find's search
    // box, list and note while Find shows them, the row box while Paste
    // and Guess show it, the check's verdict, what the row changes, and the
    // note.
    function body(v, Kit) {
        var d = v.obj, src = v.src;
        var stack = h("div", "sdl-stack");

        // FindPart (40-66): the search box, then 12 under it the list in
        // DialogList (45, Dialogs.xaml 252-258) at most 300 tall (49), its
        // rows in a scroll view of its own (DialogListBox, 261-276), and
        // 10 under the list the line for no match, DialogNote (64-65,
        // Dialogs.xaml 147-151), while no row matches (290).
        var find = el("div", "sdl-find", null, stack);
        find.appendChild(searchBox(v, Kit));
        var frame = v.listFrame = el("div", "pr-cf-list sdl-list", null, find);
        var box = v.list = el("div", "sdl-scroll", null, frame);
        box.setAttribute("role", "listbox");
        box.setAttribute("aria-label", W.SdlMappingDialog_FindList);
        box.setAttribute("data-ui", "ScrollViewer");
        var empty = el("div", "sdl-note", W.SdlMappingDialog_FindNone, find);
        shownBy(src, d, find, "FindPartVisible");
        shownBy(src, d, empty, "FindEmptyVisible");
        drawRows(v);
        src.watch(d, "FindListItems", function () { drawRows(v); });
        src.watch(d, "FindListSelectedIndex", function (now) {
            v.listWait = false;
            drawPick(v, now);
            if (!v.picks) v.sel = v.drawn;
        });
        listKeys(v);
        listPointer(v);

        // The row box, hidden by Find (81).
        var rows = rowBox(v, Kit);
        stack.appendChild(rows);
        shownBy(src, d, rows, "RowBoxVisible");

        // VerdictLine (77-78): 12 under the box, 14 and wrapping, read out
        // politely: the lead in the brush the box names, ColdBrush when the
        // text passes the check and WaitBrush when it does not (161), a
        // space, then the detail in the tertiary text. Find hides it (82).
        var verdict = el("div", "sdl-verdict", null, stack);
        verdict.setAttribute("aria-live", "polite");
        var lead = el("span", "sdl-lead", null, verdict);
        el("span", null, " ", verdict);
        var detail = el("span", "sdl-verdict-detail", null, verdict);
        function verdictShown() {
            lead.textContent = str(d.VerdictLeadText);
            lead.classList.toggle("cold", d.VerdictLeadBrush === "ColdBrush");
            lead.classList.toggle("wait", d.VerdictLeadBrush === "WaitBrush");
            detail.textContent = str(d.VerdictDetailText);
        }
        verdictShown();
        src.watch(d, ["VerdictLeadText", "VerdictLeadBrush", "VerdictDetailText"], verdictShown);
        shownBy(src, d, verdict, "VerdictLineVisible");

        // ChangeLine (82): 10 under the verdict, 14 and wrapping, while a
        // row would be applied (ShowChange, 188-192).
        var change = el("div", "sdl-change", null, stack);
        function changeShown() { change.textContent = str(d.ChangeLineText); }
        changeShown();
        src.watch(d, "ChangeLineText", changeShown);
        shownBy(src, d, change, "ChangeLineVisible");

        // NoteLine (84): DialogNote, 10 under what is over it, its words
        // the mode's (69-79, 132).
        var note = el("div", "sdl-note", null, stack);
        function noteShown() { note.textContent = str(d.NoteLineText); }
        noteShown();
        src.watch(d, "NoteLineText", noteShown);
        return stack;
    }

    // Open a File (26-28): the computer's own file picker, which offers
    // text files first and every file after them, as the dialog's filter
    // does (SdlMappingDialog.xaml.cs 419-423), then the file to the box at
    // /transfer/ marked for an open dialog, and its token to OpenFile_Click,
    // which reads it as the file the picker chose and puts its text in the
    // row box (model/SdlMapping.cs, OpenFile). The click waits behind the
    // texts typed before it, as Paste does, so the file's text is the last
    // the row box takes. WPF's file dialog holds the window until it closes,
    // so a second press waits for the first file to reach the box.
    function openFile(v) {
        if (shown !== v || v.uploading || !v.src.has(v.obj, "OpenFile_Click")) return;
        var input = h("input");
        input.type = "file";
        input.accept = ".txt";
        input.addEventListener("change", function () {
            var file = input.files && input.files[0];
            if (!file || shown !== v) return;
            v.uploading = true;
            global.fetch("/transfer/", {
                method: "POST",
                credentials: "same-origin",
                cache: "no-store",
                headers: { "X-PadForge-File": encodeURIComponent(file.name), "X-PadForge-Open": "1" },
                body: file
            }).then(function (r) {
                return r.status === 200 ? r.json() : null;
            }).then(function (answer) {
                if (shown !== v || !answer || typeof answer.token !== "string") return;
                var before = v.afterSend;
                v.afterSend = function () {
                    if (before) before();
                    if (shown === v && v.src.has(v.obj, "OpenFile_Click"))
                        v.src.invoke(v.obj, "OpenFile_Click", { token: answer.token });
                };
                pump(v);
            }, function () { }).then(function () { v.uploading = false; });
        });
        input.click();
    }

    // The foot (24-35): Open a File, DialogQuietButton, leading it while
    // the box says it is Visible, then Cancel, then Paste, Apply or Add,
    // DialogPrimaryButton, enabled while the check passed or a row of
    // Find's list is picked (163 and 325).
    function foot(v) {
        var d = v.obj, src = v.src;
        var file = button("sdl-open-file", W.SdlMappingDialog_OpenFile);
        file.addEventListener("click", function () { openFile(v); });
        shownBy(src, d, file, "OpenFileButtonVisible");
        var no = button("pr-dlg-button", W.Common_Cancel);
        no.addEventListener("click", function () { cancel(v); });
        var yes = button("ember-primary pr-dlg-button", str(d.PrimaryButtonContent));
        yes.addEventListener("click", function () { primary(v); });
        function yesShown() {
            yes.textContent = str(d.PrimaryButtonContent);
            yes.disabled = d.PrimaryButtonEnabled !== true || !src.has(d, "Primary_Click");
        }
        yesShown();
        src.watch(d, ["PrimaryButtonContent", "PrimaryButtonEnabled"], yesShown);
        v.foot.appendChild(file);
        v.foot.appendChild(no);
        v.foot.appendChild(yes);
    }

    function openSdlDialog(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        var src = v.src;
        v.queue = [];
        v.busy = false;
        v.afterSend = null;
        v.rows = [];
        v.byId = {};
        v.sel = -1;
        v.drawn = -1;
        v.picks = 0;
        v.stop = null;
        v.pressing = false;
        v.uploading = false;
        v.search = { active: false, prefix: "", matched: -1, chars: [], round: 0 };
        v.searching = function () { return false; };
        v.listWait = false;
        v.listRound = 0;
        v.cancel = function () { cancel(v); };
        v.enter = function () { primary(v); };
        Win.frame(v, str(d.Title), { id: "sdl-dlg", wide: true, cls: "sdl-dialog" });
        Win.subtitle(v, "");
        src.watch(d, "Title", function (t) {
            var title = v.frame.querySelector(".pr-dlg-title");
            if (title) title.textContent = str(t);
        });
        v.body.appendChild(body(v, Kit));
        foot(v);
        var fromKeyboard = keyLast;
        Win.mount(v);
        Win.run(v);
        grow(v.rowBox);
        // InitialFocus.First on the search box and the row box (41 and
        // 69, Common/InitialFocus.cs 34-48): when a key opened the dialog,
        // the box it shows takes the focus, and when the mouse did, nothing
        // does.
        if (fromKeyboard && !v.frame.contains(document.activeElement)) {
            var first = d.FindPartVisible === true ? v.searchBox : d.RowBoxVisible === true ? v.rowBox : null;
            if (first) first.focus({ preventScroll: true });
        }
    }

    // -- The Download From dialog --

    // OK (21-23), and Enter, since it is IsDefault: Ok_Click on the box once
    // the address typed before it has gone. When the box refuses the
    // address it shows the line that says why and puts the focus in the box
    // (DownloadFromDialog.xaml.cs 29-33), which the page does once the box
    // would have answered.
    function ok(v) {
        if (shown !== v) return;
        v.afterSend = function () {
            if (shown !== v || !v.src.has(v.obj, "Ok_Click")) return;
            v.src.invoke(v.obj, "Ok_Click");
            v.src.settle(v.obj, "ErrorTextVisible", function (now) {
                if (shown === v && now === true) v.addressBox.focus({ preventScroll: true });
            });
        };
        pump(v);
    }

    // The window (DownloadFromDialog.xaml): Wide (9), with no X and the
    // padding a Wide dialog gives its body. The body (27-38) is the address
    // box, DialogTextBox as the search box above is, its words its
    // placeholder and its name (28-31), which the box opens with Download
    // From's address (DownloadFromDialog.xaml.cs 18) and whose text goes to
    // the box as it is typed, which hides the line under it (24). That line
    // says why OK did not take the address, 10 under the box at 13 in the
    // wait color and wrapping, read out politely, while the box says it
    // shows (33-35). The note, DialogNote, is 10 under that (36-37). The
    // foot is Cancel, then OK, DialogPrimaryButton (17-25).
    function openFromDialog(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = shown = Win.view(d, before);
        var src = v.src;
        v.queue = [];
        v.busy = false;
        v.afterSend = null;
        v.cancel = function () { cancel(v); };
        v.enter = function () { ok(v); };
        Win.frame(v, str(d.Title), { id: "df-dlg", wide: true, cls: "df-dialog" });
        Win.subtitle(v, "");
        src.watch(d, "Title", function (t) {
            var title = v.frame.querySelector(".pr-dlg-title");
            if (title) title.textContent = str(t);
        });
        var stack = h("div", "sdl-stack");
        var input = v.addressBox = Kit.keyboardRing(src, h("input", "text-box df-box"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.placeholder = W.ControllerDatabase_DownloadFromBox;
        input.setAttribute("aria-label", W.ControllerDatabase_DownloadFromBox);
        liveBox(v, Kit, input, "AddressBoxText", {});
        stack.appendChild(input);
        var error = el("div", "df-error", W.ControllerDatabase_DownloadFromRule, stack);
        error.setAttribute("aria-live", "polite");
        shownBy(src, d, error, "ErrorTextVisible");
        el("div", "sdl-note", W.ControllerDatabase_DownloadFromNote, stack);
        v.body.appendChild(stack);
        var no = button("pr-dlg-button", W.Common_Cancel);
        no.addEventListener("click", function () { cancel(v); });
        var yes = button("ember-primary pr-dlg-button", W.Common_OK);
        yes.addEventListener("click", function () { ok(v); });
        v.foot.appendChild(no);
        v.foot.appendChild(yes);
        var fromKeyboard = keyLast;
        Win.mount(v);
        Win.run(v);
        // InitialFocus.First on the address box (28): when a key opened the
        // dialog, the box takes the focus, and when the mouse did, nothing
        // does.
        if (fromKeyboard && !v.frame.contains(document.activeElement)) input.focus({ preventScroll: true });
    }

    // The dialog for the object the box holds open, by its class.
    function openDialog(d, before) {
        if (d.$type === "DownloadFromDialog") openFromDialog(d, before);
        else openSdlDialog(d, before);
    }

    function closeDialog(restore) {
        var v = shown;
        if (!v) return;
        shown = null;
        v.pressing = false;
        v.queue = [];
        v.afterSend = null;
        if (v.list && v.list.boxBar && v.list.boxBar.stop) v.list.boxBar.stop();
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialog the box holds open for a page, from each graph on, as
    // pad-shift.js follows the Shift Layer window: the Devices view model's
    // SDL mapping dialog (root.Devices, the same object as Main.Devices),
    // and the settings' Add Rows and Download From (Main.Settings). A new
    // dialog takes the place of the one shown, and none is shown once each
    // goes back to null. The box keeps one open at a time, since while one
    // is open it refuses the calls that open another (PageRoot.Profiles.cs,
    // Refuses), and each page's own opener closes the one it holds first
    // (SdlMapping.cs, ShowSdlMappingDialog, and DownloadFrom.cs).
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
            var devices = null, settings = null;
            function held() {
                return (devices && known(devices.SdlMappingDialog))
                    || (settings && (known(settings.SdlMappingDialog) || known(settings.DownloadFromDialog)))
                    || null;
            }
            function sync() {
                var d = held();
                if (shown ? shown.obj === d : !d) return;
                var before = shown ? shown.before : document.activeElement;
                closeDialog(!d);
                if (d) openDialog(d, before);
            }
            function follows() {
                if (holdSrc) holdSrc.close();
                holdSrc = new Kit.Source();
                devices = known(root.Devices);
                var main = known(root.Main);
                settings = main ? known(main.Settings) : null;
                if (devices) holdSrc.watch(devices, "SdlMappingDialog", sync);
                if (settings) holdSrc.watch(settings, ["SdlMappingDialog", "DownloadFromDialog"], sync);
                sync();
            }
            rootSrc.watch(root, ["Devices", "Main"], follows);
            follows();
        });
    }

    follow();
})(window);
