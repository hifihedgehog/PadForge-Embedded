// Checks the Settings page's Controller Database row (SettingsPage.xaml
// 640-765 at bb59658c8), PadForge's Download From dialog
// (Views/DownloadFromDialog.xaml) and the SDL mapping dialog in its Add Rows
// mode (Views/SdlMappingDialog.xaml) through the page on a box:
// - General shows the Language and Appearance cards (SettingsPage.xaml
//   328), then the Updates card, with the update rows while the box has an
//   update address, and the Controller Database row: its label, Update Now
//   with the words and state the box gives, the
//   box's report and the line under the row. More opens on Download From,
//   with the box's address, and Your Rows, with the box's line on the
//   user's rows. Use the Community's File and Clear show only when the box
//   says they apply.
// - A search for words that only Your Rows holds shows the row with More
//   opened for it, and words that only the row's own description holds
//   leave the row out, as PadForge's search reads only the items a
//   container item holds (SettingSearch.cs 159-204).
// - Change pressed with the mouse sends ChangeDatabaseAddress_Click, and
//   the box opens the Download From dialog with Download From's address,
//   no control in it holding the focus. An address PadForge refuses, typed
//   and taken by OK, shows the line that says why, and the focus goes to the
//   box (DownloadFromDialog.xaml.cs 27-34). A letter typed then hides the
//   line (24). Cancel closes it and the address stays.
// - Change pressed by a key opens the dialog with the address box holding
//   the focus (InitialFocus.First, 28). An address PadForge takes, typed
//   and taken by Enter, closes it, and Download From names it, read on a
//   fresh connection, with Use the Community's File shown. That button,
//   pressed with the mouse, puts the community's file back.
// - Add Rows pressed with the mouse puts this computer's clipboard on the
//   box first where the browser gives the page one, which the script gives
//   one row, and the box opens the SDL mapping dialog in Add Rows mode with
//   that row, its foot led by Open a File. A page served over plain http
//   has no clipboard, and the dialog then opens with the box's own. Open a File sends a file to the box, which the script makes in
//   place of the browser's file picker, which a script cannot answer, and
//   the row box takes the file's two rows. Add keeps them as the user's,
//   read on a fresh connection, and Clear then takes them away.
// Update Now is not pressed: it downloads from the network.
// settings-database-update.js presses it, with a list the test serves.
//
// The notes give numbers, booleans and PadForge's words. The run changes
// the settings, so restore the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var PAGE = "Views/SettingsPage.xaml", DF = "Views/DownloadFromDialog.xaml", SDL = "Views/SdlMappingDialog.xaml";
    var out = B.result(PAGE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        cancel: "Cancel", // 63
        add: "Add", // 65
        ok: "OK", // 67
        appearance: "Appearance", // 1096
        language: "Language", // 1425
        accessCode: "Access Code", // 1047, the box's own card
        updates: "Updates", // 1176
        database: "Controller Database", // 1187
        updateNow: "Update Now", // 1189
        updating: "Updating\u2026", // 1190
        openFile: "Open a File\u2026", // 6984
        addTitle: "Add Rows From a File or the Clipboard", // 6982
        yourRows: "Your Rows", // 7033
        addRows: "Add Rows From a File or the Clipboard\u2026", // 7035
        downloadFrom: "Download From", // 7042
        change: "Change\u2026", // 7044
        community: "Use the Community\u2019s File", // 7045
        rule: "PadForge takes an address of up to 2,048 characters that starts with https:// and names a host, on the " +
            "default port, with no user name, password or part after #.", // 7047
        clear: "Clear", // 109
        // SdlMappingDialog_AddWindows_One_Format and _Format (7012-7013),
        // which the box says with Linux in Windows' place
        // (model/PlatformWords.cs).
        oneRow: "1 row for Linux.",
        twoRows: "2 rows for Linux."
    };
    // Rows for two made-up devices, which no device on the box matches.
    var TAIL = ",a:b0,b:b1,back:b6,leftshoulder:b4,leftx:a0,lefty:a1,rightshoulder:b5,rightx:a3,righty:a4,start:b7,x:b2,y:b3,platform:Linux,";
    var ROW1 = "03000000f0ff00000100000001000000,PadForge Rows One" + TAIL;
    var ROW2 = "03000000f0ff00000200000001000000,PadForge Rows Two" + TAIL;
    var REFUSED = "http://example.com/gamecontrollerdb.txt";
    var TAKEN = "https://example.com/gamecontrollerdb.txt";
    var ownClick = HTMLInputElement.prototype.click, clip = navigator.clipboard, ownRead = clip && clip.readText;

    function list(v) { return Array.isArray(v) ? v : []; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? M.byId(o.$id) : null; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return q('.st-card[data-card="' + W.updates + '"]'); }
    function item() { var c = card(); return c && qa(".st-item", c).filter(function (i) { return i.getAttribute("data-terms"); })[0]; }
    function more() { var i = item(); return i && q(".more-row.st-more", i); }
    function grid(words) {
        var m = more();
        return m && qa(".st-db-grid", m).filter(function (g) { return q(".st-db-label", g).textContent === words; })[0];
    }
    function buttonIn(root, words) {
        return root ? qa("button", root).filter(function (b) { return b.textContent === words; })[0] || null : null;
    }
    function dfDlg() { return q(".df-dialog"); }
    function sdlDlg() { return q(".sdl-dialog"); }
    function footButton(d, words) { return d ? qa(".pr-dlg-foot button", d).filter(function (b) { return b.textContent === words; })[0] || null : null; }
    function from() { return known(vm().DownloadFromDialog); }
    function adds() { return known(vm().SdlMappingDialog); }
    function where() {
        var a = document.activeElement;
        return !a || a === document.body ? "no control" : plain(a.textContent || a.className || a.tagName).slice(0, 40);
    }
    function record(file, at, check) { out.records.push({ file: file, line: at, check: check }); }

    // The sets and calls the page sends while act runs, in order.
    async function heard(act) {
        var ownSet = M.set, ownInvoke = M.invoke, got = [];
        M.set = function (obj, prop) { got.push({ op: "set", id: obj && obj.$id, prop: prop }); return ownSet.apply(this, arguments); };
        M.invoke = function (obj, command) { got.push({ op: "invoke", id: obj && obj.$id, command: command }); return ownInvoke.apply(this, arguments); };
        try { await act(); } finally { M.set = ownSet; M.invoke = ownInvoke; }
        return got;
    }
    function said(got) { return got.map(function (g) { return g.op === "set" ? "set " + g.prop : g.command; }).join(", "); }
    function calls(got) { return got.filter(function (g) { return g.op === "invoke"; }); }
    function one(got, command, id, what) {
        var c = calls(got);
        if (c.length !== 1 || c[0].command !== command || c[0].id !== id)
            throw new Error(what + " sent " + (said(got) || "nothing") + ", not one " + command);
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function key(target, name) {
        var o = { key: name, code: name, bubbles: true, cancelable: true, composed: true };
        var down = new KeyboardEvent("keydown", o);
        target.dispatchEvent(down);
        target.dispatchEvent(new KeyboardEvent("keyup", o));
        await B.sleep(0);
        return down.defaultPrevented;
    }
    // A box's text replaced as a person selects it and types: one input
    // that empties it, then a letter at a time.
    async function retype(input, text, what) {
        B.reachable(input, what);
        input.focus();
        input.value = "";
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
        for (var i = 0; i < text.length; i++) {
            input.value += text[i];
            input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text[i] }));
            await B.sleep(15);
        }
    }
    async function freshReads(id, prop, want, what) {
        var f = await B.fresh(), got = f.get(id, prop);
        var same = want && typeof want === "object" ? got && got.$id === want.$id : got === want;
        if (!same) throw new Error("a fresh connection reads " + prop + " " + plain(JSON.stringify(got)).slice(0, 60) + " " + what);
    }

    async function dfOpened(what) {
        var d = await B.waitFor(from, 8000, "Settings' DownloadFromDialog after " + what);
        await B.waitFor(function () {
            var t = q(".pr-dlg-title", dfDlg());
            return shows(dfDlg()) && t && t.textContent === d.Title && shows(footButton(dfDlg(), W.ok));
        }, 5000, "the Download From dialog to show after " + what);
        return d;
    }
    async function dfClosed(what) {
        await B.waitFor(function () { return !from(); }, 8000, "Settings' DownloadFromDialog null after " + what);
        await B.waitFor(function () { return !dfDlg(); }, 3000, "the Download From dialog to go after " + what);
        await freshReads(vm().$id, "DownloadFromDialog", null, "after " + what);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        var s = await B.waitFor(function () { return vm() && card() && vm(); }, 20000, "the box's Settings and the Updates card");
        var sid = s.$id;
        if (from() || adds()) throw new Error("a Settings dialog is open as the run starts");
        if (String(s.SelectedSettingsGroup || "General") !== "General") {
            B.click(qa(".st-group-list .st-group-button")[0], "General");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "General" && shows(card()); }, 5000, "the General group");
        }

        // -- The row, read only --
        B.step("the row");
        var general = qa(".st-groups > section.st-group")[0];
        var titles = qa(".st-card", general).map(function (c) { return c.getAttribute("data-card"); });
        if (JSON.stringify(titles) !== JSON.stringify([W.language, W.accessCode, W.appearance, W.updates])) throw new Error("General holds the cards " + plain(JSON.stringify(titles)));
        var it = item(), row = it && q(".setting-row", it);
        var label = row && q(".st-label", row);
        if (!label || label.textContent !== W.database) throw new Error("the row's label reads " + plain(label && label.textContent));
        var update = buttonIn(row, s.IsControllerDatabaseUpdating === true ? W.updating : W.updateNow);
        if (!update) throw new Error("no Update Now with the words the box's state gives");
        if (update.disabled !== (s.IsControllerDatabaseUpdating === true || list(s.$commands).indexOf("UpdateControllerDatabaseCommand") < 0))
            throw new Error("Update Now is " + (update.disabled ? "disabled" : "enabled") + " against the box's state");
        var status = q(".st-row-status", row);
        if (!status || status.textContent !== String(s.ControllerDatabaseStatus || "") || shows(status) !== !!s.ControllerDatabaseStatus)
            throw new Error("the report differs from the box's ControllerDatabaseStatus");
        if (!q(".quiet-reset", row)) throw new Error("the row has no reset");
        var result = q(".st-db-result", it);
        if (!result || result.textContent !== String(s.ControllerDatabaseResult || "") || shows(result) !== !!s.ControllerDatabaseResult)
            throw new Error("the line under the row differs from the box's ControllerDatabaseResult");
        // The update rows (529-639) show while the box has an update
        // address, the root's HasUpdateAddress (settings.js updatesCard):
        // the status item and the three switches, then the row.
        var address = M.root().HasUpdateAddress === true;
        var items = Array.prototype.filter.call(card().children, function (c) { return c.classList.contains("st-item"); });
        var drawn = items.filter(function (i) { return i.classList.contains("st-update"); }).length;
        if (address ? drawn !== 1 || items.length !== 5 || items[0].classList.contains("st-update") !== true || items[4] !== it
                : drawn !== 0 || items.length !== 1 || qa("button", card()).some(function (b) { return /^(Check Now|Install and Restart|Release Notes)$/.test(b.textContent); }))
            throw new Error("the card holds " + items.length + " items, " + drawn + " of them the update status, with the box's update address "
                + (address ? "set" : "unset"));
        out.notes.push("General holds Language, Access Code, Appearance and Updates, " + (address ? "with the update rows the box's update address calls for"
            : "with no update row, the box having no update address") + ". The row reads " + plain(W.database) + " with " + plain(update.textContent)
            + (update.disabled ? " disabled" : " enabled") + ", the report " + (s.ControllerDatabaseStatus ? "shown" : "empty")
            + " and the line under it " + (s.ControllerDatabaseResult ? "shown" : "empty") + ", as the box holds them");

        // -- More --
        B.step("More");
        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "the row's More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 2000, "More to open");
        }
        var fromGrid = grid(W.downloadFrom), rowsGrid = grid(W.yourRows);
        if (!fromGrid || !rowsGrid) throw new Error("More holds no Download From or no Your Rows");
        var address0 = s.ControllerDatabaseAddress, own0 = s.HasOwnControllerDatabaseAddress === true;
        if (q(".st-db-address", fromGrid).textContent !== address0) throw new Error("the address differs from the box's");
        if (own0) throw new Error("Download From names an address of the user's as the run starts");
        if (shows(buttonIn(fromGrid, W.community))) throw new Error("Use the Community's File shows for the community's file");
        var mine0 = s.HasControllerDatabaseMine === true, mineLine = q(".st-db-line", rowsGrid);
        if (mineLine.textContent !== s.ControllerDatabaseMineStatus) throw new Error("the line on the user's rows differs from the box's");
        if (shows(buttonIn(rowsGrid, W.clear)) !== mine0) throw new Error("Clear shows against HasControllerDatabaseMine " + mine0);
        out.notes.push("More shows Download From with the box's address and Your Rows with the box's line, the user's rows "
            + (mine0 ? "present" : "none") + ", Use the Community's File hidden and Clear " + (mine0 ? "shown" : "hidden"));

        // -- The search over the row (SettingSearch.cs 159-204) --
        // The row's item holds the two items under More (SettingsPage.xaml
        // 648-765), so the search reads only theirs, each with the card's
        // title, the card's Terms and the group's name. "clipboard" is in Your
        // Rows alone: the row shows with More opened for the search and
        // Download From filtered out. "joystick" is in the row's own Terms
        // and tooltips alone, which a container's walk does not read: the row
        // and the card go. Escape ends each search, and More closes again.
        B.step("the search");
        if (more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "the row's More");
            await B.waitFor(function () { return !more().classList.contains("expanded"); }, 2000, "More to close");
        }
        function searchBox() { return q(".st-search .dv-search-input"); }
        function inner(words) { var g = grid(words); return g && g.closest(".st-item"); }
        async function searchFor(words) {
            await B.typeLive(searchBox(), words, "the search box", 40);
            await B.waitFor(function () { return vm().SettingsSearchText === words; }, 8000, "SettingsSearchText " + words);
            await freshReads(sid, "SettingsSearchText", words, "after typing " + words);
        }
        async function searchEnded() {
            if (!(await B.press(searchBox(), "Escape", "the search box"))) throw new Error("Escape in the search box was not taken");
            await B.waitFor(function () { return vm().SettingsSearchText === ""; }, 8000, "SettingsSearchText empty");
            await B.waitFor(function () { return shows(card()) && !more().classList.contains("expanded"); }, 3000, "the row back with More closed");
        }
        await searchFor("clipboard");
        await B.waitFor(function () { return more().classList.contains("expanded"); }, 3000, "More to open for \"clipboard\"");
        if (!shows(card()) || !shows(item()) || !shows(q(".st-label", item()))) throw new Error("\"clipboard\" hides the row");
        if (!shows(inner(W.yourRows))) throw new Error("\"clipboard\" hides Your Rows");
        if (!inner(W.downloadFrom).hidden) throw new Error("\"clipboard\" leaves Download From in");
        await searchEnded();
        await searchFor("joystick");
        await B.waitFor(function () { return item().hidden && card().hidden; }, 3000, "\"joystick\" to leave the row and its card out");
        if (more().classList.contains("expanded")) throw new Error("\"joystick\" opened More");
        await searchEnded();
        if (inner(W.downloadFrom).hidden || inner(W.yourRows).hidden) throw new Error("the end of the search left an item under More filtered out");
        record(PAGE, 649, "a search for \"clipboard\", in Your Rows alone, shows the row with More opened for it and Download From "
            + "filtered out, and \"joystick\", in the row's own Terms and tooltips alone, leaves the row and the Updates card out, "
            + "since the search reads only the items the row's item holds. Escape ends each, More closes, and the box holds "
            + "each search's words, read on a fresh connection");
        B.click(q(".fold-head", more()), "the row's More");
        await B.waitFor(function () { return more().classList.contains("expanded"); }, 2000, "More to open again");

        // -- Change with the mouse: a refused address, then Cancel --
        B.step("Change and a refused address");
        var change = buttonIn(fromGrid, W.change);
        var g0 = await heard(function () { return realClick(change, "Change"); });
        one(g0, "ChangeDatabaseAddress_Click", sid, "Change");
        var d1 = await dfOpened("Change");
        var box = q(".df-box", dfDlg()), error = q(".df-error", dfDlg());
        if (d1.Title !== W.downloadFrom) throw new Error("the dialog's title reads " + plain(d1.Title));
        if (box.value !== address0 || d1.AddressBoxText !== address0) throw new Error("the address box does not hold Download From's address");
        if (shows(error) || d1.ErrorTextVisible !== false) throw new Error("the line on a refused address shows as the dialog opens");
        if (dfDlg().contains(document.activeElement) && document.activeElement === box) throw new Error("the address box holds the focus in a dialog the mouse opened");
        if (footButton(dfDlg(), W.cancel) !== q(".pr-dlg-foot button", dfDlg())) throw new Error("Cancel does not lead the foot");
        await freshReads(sid, "DownloadFromDialog", d1, "with the dialog open");
        await retype(box, REFUSED, "the address box");
        await B.waitFor(function () { return from() && from().AddressBoxText === REFUSED; }, 3000, "the box's AddressBoxText");
        var g1 = await heard(async function () {
            await realClick(footButton(dfDlg(), W.ok), "OK");
            await B.waitFor(function () { return from() && from().ErrorTextVisible === true; }, 3000, "the box to refuse the address");
        });
        one(g1, "Ok_Click", d1.$id, "OK");
        await B.waitFor(function () { return shows(error); }, 3000, "the line on a refused address");
        if (error.textContent !== W.rule) throw new Error("the line reads " + plain(error.textContent).slice(0, 40));
        await B.waitFor(function () { return document.activeElement === box; }, 2000, "the address box to take the focus, not " + where());
        await retype(box, REFUSED + "x", "the address box");
        await B.waitFor(function () { return from() && from().ErrorTextVisible === false && !shows(error); }, 3000, "the line to go as the box is typed in");
        var g2 = await heard(function () { return realClick(footButton(dfDlg(), W.cancel), "Cancel"); });
        one(g2, "Cancel", d1.$id, "Cancel");
        await dfClosed("Cancel");
        if (vm().ControllerDatabaseAddress !== address0) throw new Error("Cancel changed Download From's address");
        out.notes.push("Change sent ChangeDatabaseAddress_Click and the dialog opened with " + plain(d1.Title) + " and the address, "
            + "the focus on " + where() + " after Cancel. OK on an http address showed PadForge's rule and put the focus in the box, "
            + "a letter typed hid it, and Cancel closed the dialog with the address kept");

        // -- Change by a key: an address PadForge takes, by Enter --
        B.step("Change by a key and a taken address");
        change = buttonIn(grid(W.downloadFrom), W.change);
        change.focus();
        var g3 = await heard(async function () {
            await key(change, "Enter");
            change.click();
        });
        one(g3, "ChangeDatabaseAddress_Click", sid, "Enter on Change");
        var d2 = await dfOpened("Enter on Change");
        box = q(".df-box", dfDlg());
        await B.waitFor(function () { return document.activeElement === box; }, 3000, "the address box to hold the focus, not " + where());
        await retype(box, TAKEN, "the address box");
        var g4 = await heard(async function () {
            await key(box, "Enter");
            await B.waitFor(function () { return !from(); }, 8000, "Enter to close the dialog");
        });
        var c4 = calls(g4);
        if (c4.length !== 1 || c4[0].command !== "Ok_Click" || c4[0].id !== d2.$id) throw new Error("Enter sent " + (said(g4) || "nothing") + ", not one Ok_Click");
        await dfClosed("Enter");
        await B.waitFor(function () {
            return vm().ControllerDatabaseAddress === TAKEN && vm().HasOwnControllerDatabaseAddress === true;
        }, 3000, "Download From to name the address taken");
        await freshReads(sid, "ControllerDatabaseAddress", TAKEN, "after Enter");
        var addr = q(".st-db-address", grid(W.downloadFrom));
        var useCommunity = await B.waitFor(function () {
            var b = buttonIn(grid(W.downloadFrom), W.community);
            return addr.textContent === TAKEN && shows(b) && b;
        }, 3000, "the address and Use the Community's File on the page");
        var g5 = await heard(function () { return realClick(useCommunity, "Use the Community's File"); });
        one(g5, "UseCommunityDatabaseCommand", sid, "Use the Community's File");
        await B.waitFor(function () {
            return vm().ControllerDatabaseAddress === address0 && vm().HasOwnControllerDatabaseAddress === false
                && addr.textContent === address0 && !shows(buttonIn(grid(W.downloadFrom), W.community));
        }, 5000, "the community's file back, with its button hidden");
        await freshReads(sid, "ControllerDatabaseAddress", address0, "after Use the Community's File");
        out.notes.push("Enter on Change opened the dialog with the focus in the address box. An https address taken by Enter sent "
            + "Ok_Click, closed the dialog and became Download From's address, read on a fresh connection, with Use the "
            + "Community's File shown, and that button put the community's file back and hid itself");

        // -- Add Rows, with this computer's clipboard --
        B.step("Add Rows");
        var secure = window.isSecureContext && !!clip && typeof ownRead === "function";
        if (secure) Object.defineProperty(clip, "readText", { configurable: true, value: function () { return Promise.resolve(ROW1); } });
        var addButton = buttonIn(grid(W.yourRows), W.addRows);
        var g6 = await heard(async function () {
            await realClick(addButton, "Add Rows");
            await B.waitFor(adds, 8000, "Settings' SdlMappingDialog after Add Rows");
        });
        var c6 = calls(g6).map(function (c) { return c.command; });
        if (c6[c6.length - 1] !== "AddDatabaseRows_Click" || (secure && c6[0] !== "SetClipboardText"))
            throw new Error("Add Rows sent " + said(g6));
        var a1 = adds(), dlg = await B.waitFor(function () { var d = sdlDlg(); return shows(d) && d; }, 5000, "the Add Rows dialog");
        if (a1.Title !== W.addTitle || q(".pr-dlg-title", dlg).textContent !== W.addTitle) throw new Error("the dialog's title reads " + plain(a1.Title));
        var footWords = qa(".pr-dlg-foot button", dlg).filter(shows).map(function (b) { return b.textContent; });
        if (JSON.stringify(footWords) !== JSON.stringify([W.openFile, W.cancel, W.add]))
            throw new Error("the foot reads " + plain(JSON.stringify(footWords)));
        var rowBox = q(".sdl-rowbox", dlg);
        if (secure) {
            if (rowBox.value !== ROW1 || a1.RowBoxText !== ROW1) throw new Error("the row box does not hold the clipboard's row");
            if (a1.VerdictLeadText !== W.oneRow || q(".sdl-lead", dlg).textContent !== W.oneRow) throw new Error("the check reads " + plain(a1.VerdictLeadText));
        }
        out.notes.push("Add Rows sent " + said(g6) + ". The dialog opened in Add Rows mode, its foot " + plain(footWords.join(", "))
            + (secure ? ", with the clipboard's row in the row box and the check reading " + plain(a1.VerdictLeadText) : ", with no clipboard handed to it"));

        // -- Open a File --
        B.step("Open a File");
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var dt = new DataTransfer(), input = this;
            dt.items.add(new File([ROW1 + "\n" + ROW2 + "\n"], "rows.txt", { type: "text/plain" }));
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
        var g7 = await heard(async function () {
            await realClick(footButton(dlg, W.openFile), "Open a File");
            await B.waitFor(function () { return adds() && adds().VerdictLeadText === W.twoRows; }, 8000, "the file's rows in the row box");
        });
        one(g7, "OpenFile_Click", a1.$id, "Open a File");
        await B.waitFor(function () { return rowBox.value === ROW1 + "\n" + ROW2 + "\n" && q(".sdl-lead", dlg).textContent === W.twoRows; }, 3000,
            "the row box and the check on the page");
        var addNow = footButton(dlg, W.add);
        if (addNow.disabled) throw new Error("Add is disabled with two rows that pass");
        out.notes.push("Open a File sent OpenFile_Click with the file's token, and the row box took the file's two rows, the check "
            + "reading " + plain(W.twoRows) + " with Add enabled");

        // -- Add, then Clear --
        B.step("Add and Clear");
        var g8 = await heard(function () { return realClick(addNow, "Add"); });
        one(g8, "Primary_Click", a1.$id, "Add");
        await B.waitFor(function () { return !adds() && !sdlDlg(); }, 8000, "the dialog to close after Add");
        await freshReads(sid, "SdlMappingDialog", null, "after Add");
        await B.waitFor(function () { return vm().HasControllerDatabaseMine === true; }, 8000, "the rows kept as the user's");
        await freshReads(sid, "HasControllerDatabaseMine", true, "after Add");
        var clearButton = await B.waitFor(function () {
            var b = buttonIn(grid(W.yourRows), W.clear);
            return shows(b) && !b.disabled && q(".st-db-line", grid(W.yourRows)).textContent === vm().ControllerDatabaseMineStatus && b;
        }, 3000, "Clear and the line on the user's rows");
        var mineWords = vm().ControllerDatabaseMineStatus;
        var g9 = await heard(function () { return realClick(clearButton, "Clear"); });
        one(g9, "ClearControllerDatabaseMineCommand", sid, "Clear");
        await B.waitFor(function () { return vm().HasControllerDatabaseMine === false; }, 8000, "the user's rows to go");
        await B.waitFor(function () { return !shows(buttonIn(grid(W.yourRows), W.clear)); }, 3000, "Clear to hide");
        await freshReads(sid, "HasControllerDatabaseMine", false, "after Clear");
        out.notes.push("Add sent Primary_Click, closed the dialog and kept the rows, read on a fresh connection, the line reading "
            + plain(mineWords) + " with Clear shown. Clear sent ClearControllerDatabaseMineCommand, the rows went and Clear hid");

        record(PAGE, 649, "The Controller Database row shows the box's label, Update Now with its words and state, the report and "
            + "the line under the row as the box holds them, with the row's reset. Update Now was not pressed: it downloads from "
            + "the network");
        record(PAGE, 704, "Download From shows the box's address. Change, pressed with the mouse or by Enter, sends "
            + "ChangeDatabaseAddress_Click, which opens the Download From dialog. An address taken there becomes Download From's, "
            + "read on a fresh connection, with Use the Community's File shown, and that button puts the community's file back");
        record(PAGE, 730, "Your Rows shows the box's line on the user's rows. Add Rows sends AddDatabaseRows_Click"
            + (secure ? ", after it hands the computer's clipboard to the box," : ", alone on a page the browser gives no clipboard, "
                + "as on one served over plain http,")
            + " which opens the SDL mapping dialog in Add Rows mode. Rows added there are kept as the user's, read on a fresh "
            + "connection, and Clear sends ClearControllerDatabaseMineCommand, which takes them away");
        record(DF, 28, "The address box opens with Download From's address, takes the focus when a key opened the dialog and none "
            + "when the mouse did, and sends its text as it is typed");
        record(DF, 33, "OK on an http address shows PadForge's rule in this line and puts the focus in the box, and a letter typed "
            + "hides the line again");
        record(DF, 21, "OK, pressed with the mouse or by Enter in the box, sends Ok_Click, which takes an https address and closes "
            + "the dialog");
        record(DF, 19, "Cancel sends Cancel, which closes the dialog with Download From's address kept, read on a fresh connection");
        record(SDL, 26, "Open a File leads the foot in Add Rows mode and sends a file to the box with OpenFile_Click, whose rows go "
            + "in the row box and pass the check. The script made the file in place of the browser's file picker");
        record(SDL, 31, "In Add Rows mode the primary button reads Add, and sends Primary_Click, which closes the dialog and keeps "
            + "the rows as the user's");
        out.skipped.push({ line: 654, why: "Update Now downloads the controller database from the network" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        if (clip && ownRead && Object.prototype.hasOwnProperty.call(clip, "readText")) delete clip.readText;
        try {
            var s1 = vm();
            if (s1 && from()) {
                M.invoke(from(), "Cancel");
                await B.waitFor(function () { return !from(); }, 8000, "the Download From dialog's clean-up");
                out.notes.push("clean-up: an open Download From dialog was canceled");
            }
            if (s1 && adds()) {
                M.invoke(adds(), "Cancel");
                await B.waitFor(function () { return !adds(); }, 8000, "the Add Rows dialog's clean-up");
                out.notes.push("clean-up: an open Add Rows dialog was canceled");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + plain(e && e.message || e);
        }
    }
    out.notes = out.notes.map(plain);
    if (!out.ok) out.records = [];
    return out;
})()
