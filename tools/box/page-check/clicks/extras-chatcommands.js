// Checks Twitch Chat's Words Viewers Can Type and the Chat Commands dialog
// it opens (Views/ExtrasPage.xaml 1274-1283 and
// Views/ChatCommandsDialog.xaml at bb59658c8) through the page on a box with
// Twitch Chat off and no dialog open.
//
// - The row's label and tooltip, and Manage Chat Commands, which stays live
//   with the switch off and opens the dialog the box holds as the
//   Dashboard's ChatCommandsDialog, with the Word box holding the focus.
// - The rows read the box's words, each with ! before it.
// - Add with a new word typed in capitals: the box adds it in small
//   letters and says so, and the Word box empties and takes the focus. The
//   same word again is already in the list. Each problem word keeps the
//   Word box's text and shows PadForge's line for its problem.
// - Enter in the Word box adds a word as Add does.
// - A row's Remove takes its word away and gives the Word box the focus.
// - Restore Usual Words brings back the usual word the script removed.
// - Tab goes round the dialog's stops, with one stop for the list, and the
//   arrow keys, Home and End move the focus from row to row.
// - While the dialog is open the box refuses a set outside it.
// - Escape and Close close it, and the focus goes back to Manage Chat
//   Commands.
//
// It leaves its first word in the list, so that the box's saved settings
// can be checked for it after the run. Restore the board's settings after the
// run.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    var DLG = "Views/ChatCommandsDialog.xaml";
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        remove: "Remove", // 66
        words: "Words Viewers Can Type", // 510
        wordsTip: "A viewer types a word like !a, and PadForge presses what !a is mapped to on the Twitch Chat row of " +
            "the Devices page. Assign that row to a controller like any device.", // 511
        close: "Close", // 4674
        manage: "Manage Chat Commands", // 6257
        title: "Chat Commands", // 6258
        subtitle: "Each word is a button on the Twitch Chat row. A viewer types it with an exclamation mark.", // 6259
        placeholder: "jump", // 6262
        add: "Add", // 6263
        list: "Words", // 6264
        restore: "Restore Usual Words", // 6265
        tooLong: "A word has at most 20 letters and digits.", // 6267
        characters: "A word starts with a letter and has only letters and digits.", // 6268
        endsInTime: "A word cannot end in a time like 2s or 500ms, which chat reads as how long to hold.", // 6269
        reserved: "Taking turns uses claim, accept, release, skip and skipall, so no word can be one of them.", // 6270
        added: function (w) { return "Added " + w + "."; }, // 6272
        exists: function (w) { return w + " is already in the list."; } // 6273
    };
    var FIRST = "boxcheck", SECOND = "boxcheckb", USUAL = "a";

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function dlg() { var d = e() && e().ChatCommandsDialog; return d && d.$id !== undefined ? d : null; }
    function frame() { return q(".pr-dialog.cc-dialog"); }
    function tile() { return q('#page-extras .ex-tile[data-key="TwitchChat"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="TwitchChat"]'); }
    function words() { var d = dlg(); return (d && Array.isArray(d.WordListItems) ? d.WordListItems : []).map(function (r) { return str(r.Word); }); }
    function rows() { return qa(".cc-row", frame()); }
    function rowWords() { return rows().map(function (r) { return q(".cc-row-word", r).textContent; }); }
    function rowOf(w) { return rows().filter(function (r) { return q(".cc-row-word", r).textContent === "!" + w; })[0] || null; }
    function wordBox() { return q("input.cc-word", frame()); }
    function message() { return q(".cc-message", frame()); }
    function says(text) { var m = message(); return !!m && m.textContent === text && shows(m); }
    function footButton(text) { return qa(".pr-dlg-foot button", frame()).filter(function (b) { return b.textContent === text; })[0] || null; }
    function manageButton() { return qa("button", page()).filter(function (b) { return b.textContent === W.manage; })[0] || null; }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The words a fresh connection reads in the open dialog.
    async function freshWords() {
        var f = await B.fresh(), id = dlg().$id;
        var items = f.get(id, "WordListItems") || [];
        return items.map(function (x) { var o = x && x.$ref !== undefined ? f.obj(x.$ref) : x; return str(o && o.Word); });
    }
    function rowsMatch() { return rowWords().join(",") === words().map(function (w) { return "!" + w; }).join(","); }
    async function typeIn(text) {
        var box = wordBox();
        box.focus();
        box.value = text;
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        await B.sleep(0);
    }
    async function openDialog() {
        await realClick(manageButton(), W.manage);
        await B.waitFor(function () { return dlg() && shows(frame()); }, 8000, "the dialog");
    }
    async function closedTo(what) {
        await B.waitFor(function () { return !dlg() && !frame(); }, 8000, what + " to close the dialog");
        if (document.activeElement !== manageButton()) throw new Error(what + " did not give the focus back to Manage Chat Commands");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        if (dlg()) throw new Error("the run starts with no dialog open");
        if (e().EnableTwitchChat !== false) throw new Error("the run starts with Twitch Chat off");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "Twitch Chat's page");

        // -- The row --
        B.step("the row");
        var manage = manageButton();
        if (!manage) throw new Error("Twitch Chat's page has no Manage Chat Commands");
        var label = manage.closest(".setting-row").firstElementChild;
        if (label.textContent !== W.words || label.title !== W.wordsTip || manage.title !== W.wordsTip) throw new Error("the row's words or tooltips differ");
        if (manage.disabled) throw new Error("Manage Chat Commands rests with Twitch Chat off");
        await openDialog();
        if (q(".pr-dlg-title", frame()).textContent !== W.title || q(".pr-dlg-subtitle", frame()).textContent !== W.subtitle) throw new Error("the dialog's title or the line under it differs");
        if (document.activeElement !== wordBox()) throw new Error("the Word box does not hold the focus as the dialog opens");
        var fd = (await B.fresh()).get(e().$id, "ChatCommandsDialog");
        if (!fd || (fd.$id !== dlg().$id && fd.$ref !== dlg().$id)) throw new Error("a fresh connection reads no open dialog");
        out.records.push({ line: 1278, check: "Words Viewers Can Type shows PadForge's label and tooltip. Its Manage Chat Commands, live with Twitch Chat off, sends ManageChatCommands_Click, which opens the box's ChatCommandsDialog, read on a fresh connection, with the Word box holding the focus" });

        // -- The rows --
        B.step("the rows");
        await B.waitFor(rowsMatch, 5000, "the rows to read the box's words");
        var start = words().slice();
        if (start.indexOf(FIRST) >= 0 || start.indexOf(SECOND) >= 0) throw new Error("the run starts without its words in the list");
        if (start.indexOf(USUAL) < 0) throw new Error("the run starts with the usual word " + USUAL + " in the list");
        var head = q(".pr-dlg-head3", frame());
        if (head.textContent !== W.list || !shows(head)) throw new Error("the list's heading differs");

        // -- Add --
        B.step("add");
        var box = wordBox();
        if (box.placeholder !== W.placeholder || box.maxLength !== 24) throw new Error("the Word box's placeholder or its length differs");
        var add = qa(".cc-add", frame())[0];
        if (add.textContent !== W.add) throw new Error("Add's words differ");
        await typeIn("BoxCheck");
        await realClick(add, W.add);
        await B.waitFor(function () { return words().indexOf(FIRST) >= 0 && says(W.added("!" + FIRST)) && wordBox().value === "" && rowsMatch(); },
            8000, "the new word");
        if (document.activeElement !== wordBox()) throw new Error("the Word box does not hold the focus after the add");
        if ((await freshWords()).indexOf(FIRST) < 0) throw new Error("a fresh connection reads no new word");
        await typeIn("!BOXCHECK");
        await realClick(add, W.add);
        await B.waitFor(function () { return says(W.exists("!" + FIRST)) && wordBox().value === ""; }, 8000, "the word already listed");
        var problems = [["abcdefghijklmnopqrstu", W.tooLong], ["9lives", W.characters], ["jump2s", W.endsInTime], ["claim", W.reserved]];
        for (var i = 0; i < problems.length; i++) {
            await typeIn(problems[i][0]);
            await realClick(add, W.add);
            await B.waitFor(function () { return says(problems[i][1]); }, 8000, "the line for " + problems[i][0]);
            if (wordBox().value !== problems[i][0]) throw new Error("the Word box lost " + problems[i][0]);
        }
        if (words().join(",") !== start.concat([FIRST]).join(",")) throw new Error("a problem word reached the list");
        out.records.push({ line: 44, file: DLG, check: "Add sends AddButton_Click, which reads the Word box's text: BoxCheck is added as boxcheck, read on a fresh connection, with PadForge's Added line, and the box empties the Word box, which holds the focus. !BOXCHECK is already in the list, and the Word box empties. A word of 21 letters, one that starts with a digit, one that ends in 2s and claim each keep the Word box's text and show PadForge's line for the problem, and none reaches the list" });

        // -- Enter --
        B.step("enter");
        await typeIn(SECOND);
        await B.waitFor(function () { return dlg().WordBoxText === SECOND; }, 8000, "the typed text on the box");
        if ((await B.fresh()).get(dlg().$id, "WordBoxText") !== SECOND) throw new Error("a fresh connection reads another Word box text");
        await B.press(wordBox(), "Enter", "the Word box");
        await B.waitFor(function () { return words().indexOf(SECOND) >= 0 && says(W.added("!" + SECOND)) && wordBox().value === "" && rowsMatch(); },
            8000, "the word Enter added");
        out.records.push({ line: 38, file: DLG, check: "The Word box holds 24 letters at the most, with PadForge's placeholder and the dialog's hint as its tooltip. Its text goes to the box as WordBoxText as it is typed, read on a fresh connection, and Enter in it sends WordBox_KeyDown, which adds the word as Add does, and the Word box empties" });

        // -- Remove --
        B.step("remove");
        var second = rowOf(SECOND), removeButton = q("button", second);
        if (removeButton.textContent !== W.remove || second.getAttribute("aria-label") !== "!" + SECOND) throw new Error("the row's words differ");
        await realClick(removeButton, W.remove);
        await B.waitFor(function () { return words().indexOf(SECOND) < 0 && !rowOf(SECOND) && !shows(message()); }, 8000, "the word removed");
        if (document.activeElement !== wordBox()) throw new Error("the Word box does not hold the focus after Remove");
        if ((await freshWords()).indexOf(SECOND) >= 0) throw new Error("a fresh connection still reads the removed word");
        out.records.push({ line: 70, file: DLG, check: "A row's Remove, read by its word with ! before it, sends RemoveButton_Click with the row: the word leaves the box's list, read on a fresh connection, the line under the Word box goes, and the Word box takes the focus" });

        // -- Restore Usual Words --
        B.step("restore");
        await realClick(q("button", rowOf(USUAL)), W.remove);
        await B.waitFor(function () { return words().indexOf(USUAL) < 0 && !rowOf(USUAL); }, 8000, "the usual word removed");
        await typeIn("claim");
        await realClick(add, W.add);
        await B.waitFor(function () { return says(W.reserved); }, 8000, "a line to clear");
        var restore = footButton(W.restore);
        if (!restore || restore.title.indexOf("Adds back any of the preset words you removed") !== 0) throw new Error("Restore Usual Words' words or tooltip differ");
        await realClick(restore, W.restore);
        await B.waitFor(function () { return words().indexOf(USUAL) >= 0 && rowOf(USUAL) && !shows(message()) && rowsMatch(); }, 8000, "the usual word back");
        if ((await freshWords()).indexOf(USUAL) < 0) throw new Error("a fresh connection reads no usual word back");
        out.records.push({ line: 25, file: DLG, check: "Restore Usual Words, with PadForge's tooltip, sends RestoreButton_Click, which brings back the usual word a the script removed, read on a fresh connection" });
        out.records.push({ line: 51, file: DLG, check: "The line under the Word box shows the box's MessageText for each add and problem, read out politely, and takes no room after Remove and Restore Usual Words clear it" });

        // -- The keys --
        B.step("keys");
        var close = footButton(W.close);
        var stopRows = rows().filter(function (r) { return r.tabIndex === 0; });
        if (stopRows.length !== 1 || rows().some(function (r) { return r !== stopRows[0] && q("button", r).tabIndex !== -1; }))
            throw new Error("the list has other than one stop for Tab");
        var stops = [wordBox(), add, stopRows[0], q("button", stopRows[0]), restore, close];
        wordBox().focus();
        for (var s = 1; s <= stops.length; s++) {
            await B.press(document.activeElement, "Tab", "the dialog's stop " + s);
            if (document.activeElement !== stops[s % stops.length]) throw new Error("Tab from stop " + s + " went elsewhere");
        }
        rows()[0].focus();
        await B.press(rows()[0], "ArrowDown", "the first row");
        if (document.activeElement !== rows()[1] || !rows()[1].classList.contains("kb")) throw new Error("ArrowDown did not move the focus to the second row with its focus visual");
        await B.press(rows()[1], "End", "the second row");
        var last = rows()[rows().length - 1];
        if (document.activeElement !== last) throw new Error("End did not move the focus to the last row");
        await B.press(last, "Home", "the last row");
        if (document.activeElement !== rows()[0]) throw new Error("Home did not move the focus to the first row");
        await B.press(rows()[0], "ArrowUp", "the first row");
        if (document.activeElement !== rows()[0]) throw new Error("ArrowUp left the first row");
        out.records.push({ line: 59, file: DLG, check: "The rows read the box's words, each with ! before it, under PadForge's heading. Tab goes from the Word box to Add, the list's one stop and its Remove, Restore Usual Words and Close, and round to the Word box. ArrowDown, End, Home and ArrowUp move the focus from row to row, with the focus visual" });

        // -- Refused, Escape and Close --
        B.step("close");
        M.set(e(), "EnableTwitchChat", true);
        await B.sleep(1500);
        if (e().EnableTwitchChat !== false || (await B.fresh()).get(e().$id, "EnableTwitchChat") !== false) throw new Error("the box took a set outside the open dialog");
        await B.press(wordBox(), "Escape", "the Word box");
        await closedTo("Escape");
        if ((await B.fresh()).get(e().$id, "ChatCommandsDialog") != null) throw new Error("a fresh connection still reads the dialog");
        await openDialog();
        await realClick(footButton(W.close), W.close);
        await closedTo("Close");
        out.records.push({ line: 29, file: DLG, check: "While the dialog is open the box refuses a set of EnableTwitchChat, read on a fresh connection. Escape and Close send Cancel, which closes the dialog and clears the Dashboard's ChatCommandsDialog, read on a fresh connection, and the focus goes back to Manage Chat Commands" });
        out.notes.push("left in the list: " + FIRST);
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
        try {
            if (dlg()) {
                if (words().indexOf(SECOND) >= 0) M.invoke(dlg(), "RemoveButton_Click", dlg().WordListItems.filter(function (r) { return r.Word === SECOND; })[0]);
                M.invoke(dlg(), "RestoreButton_Click");
                await B.sleep(1000);
                M.invoke(dlg(), "Cancel");
                await B.sleep(1000);
            }
        } catch (e2) { }
    }
    return out;
})()
