// Clicks the Devices page's Bliss-Box tools (pages/devices.js, the Settings
// card's device tools, DevicesPage.xaml 2796-2815) and their two dialogs
// (pages/devices-bliss.js) on a box that reads a Bliss-Box GPA 4.86 test
// port on uhid, player 1, 16D0:0D04, which answers the API's feature
// reports as BlissBoxSession.cs asks them
// (tools/linux-probe/bliss-standin.py). The run turns Read Bliss-Box Adapters on if it is off
// and puts it back after. With --set '{"phase":"n64"}' the port holds an
// N64 controller with a Controller Pak, and the run checks:
// - The port's row shows Player Number, Back Up Controller Pak and Restore
//   Controller Pak, each a DeviceButton tipped with PadForge's words and on
//   while the port is idle, and no Dreamcast Screen.
// - Back Up sends PakBackup_Click, and once the job has read the pak the
//   box offers the file under PadForge's name for it, 32,768 bytes, the
//   test port's pak byte for byte, and the status line reads PadForge's
//   words with that name.
// - Restore posts the file picked and sends PakRestore_Click with its
//   token: a file of the wrong size reads PadForge's words for it, and one
//   of 32,768 bytes asks PadForge's question as the settings' confirm,
//   whose Cancel writes nothing and whose Restore writes the file and reads
//   PadForge's words with its name. A press belongs to the port selected as
//   it came (MainWindow.BlissBox.cs 26): with another row picked before the
//   file is chosen the page posts nothing, and with one picked while the
//   file is posted it sends no press.
// - Player Number sends BlissBoxPlayer_Click, the box holds the dialog as
//   the settings' BlissBoxPlayerDialog and the page shows it with
//   PadForge's title, the line under it in Linux's words, the port's line,
//   Player with 1 to 4 and 1 picked, its reset, Cancel with the focus and
//   Set Player. A pick and the reset reach the box, Cancel and Escape close
//   it, and Set Player 2 makes the port player 2, which comes back as a new
//   device, and the run sets it back to 1 the same way.
// With --set '{"phase":"dreamcast"}' the port holds a Dreamcast controller,
// and the run checks:
// - The row shows Player Number and Dreamcast Screen and no pak tools.
// - Dreamcast Screen sends DreamcastScreen_Click, the box holds the dialog
//   as the settings' DreamcastScreenDialog and the page shows it with
//   PadForge's title and line, the preview of the adapter's picture, Show
//   listing PadForge's seven modes with the adapter's picked, its hint,
//   Cancel and Save.
// - Chosen Picture shows Choose Picture and its hint. A file PadForge cannot
//   read shows PadForge's notice over the dialog, and a VMU Animator .lcd
//   file changes the preview. Save closes the dialog and the status line
//   reads PadForge's words with the mode's name. Opened again, the dialog
//   shows Chosen Picture, and The Adapter's Picture saved puts the
//   adapter's picture back.
// The test port's own record says what reached it: the pak's and the
// picture's state, the writes and the player changes. Each step reads the
// box's values on a fresh connection too. Copy the box's settings before
// the run and restore them after. Give box-click.py --limit 300.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var PLAYER_DLG = "Views/BlissBoxPlayerDialog.xaml", DC_DLG = "Views/DreamcastScreenDialog.xaml";
    var DOTS = String.fromCharCode(0x2026), RSQ = String.fromCharCode(0x2019), MID = String.fromCharCode(0x00B7);
    var phase = args.phase === "dreamcast" || args.phase === "arrows" ? args.phase : "n64";

    // PadForge's words (Resources/Strings/Strings.resx at bb59658c8, by
    // line). BlissBoxPlayer_Message names Windows, which the box reads with
    // Linux in its place (model/PlatformWords.cs).
    var T = {
        player: ["Player Number" + DOTS, "Sets this port" + RSQ + "s player number, 1 to 4. The adapter stores it and reconnects as that player."], // 1584-1585
        dreamcast: ["Dreamcast Screen" + DOTS, "Sets what the Dreamcast pad" + RSQ + "s VMU shows: the adapter" + RSQ + "s own picture, the active profile"
            + RSQ + "s name, number or picture, the clock, the play time, or a picture you choose."], // 1586-1587
        backup: ["Back Up Controller Pak" + DOTS, "Saves the Controller Pak in this N64 controller to a 32 KB .mpk file, the format N64 emulators read."], // 1590-1591
        restore: ["Restore Controller Pak" + DOTS, "Writes a 32 KB .mpk file to the Controller Pak in this N64 controller, replacing every save on it."] // 1592-1593
    };
    var LINE = "Bliss-Box port {0} " + MID + " {1} " + MID + " firmware {2}";                                 // 1582
    var NAMES = { n64: "Nintendo 64 controller", dreamcast: "Dreamcast controller", arrows: "PlayStation digital pad" }; // BlissBoxControllers.cs 200, 203, 249
    var FIRMWARES = { n64: "4.86", dreamcast: "4.86", arrows: "3.34" };
    var ARROWS = "Read Arrows One by One";                                                                     // 1594
    var ARROWS_TIP = "Asks this PlayStation pad for its directions directly, so left and right, or up and down, register together on a dance mat from the first step. They arrive as the Up, Down, Left, and Right Arrow buttons, which firmware 3.34 also sends on its own once opposite directions have been pressed, and PadForge stops asking then. Until then the adapter skips most of its own reads of the pad."; // 1595
    var PLAYER_TITLE = "Player Number", PLAYER_LINE = "The adapter stores the number and reconnects, which Linux sees as a new device."; // 1597-1598
    var PLAYER_LABEL = "Player", SET_PLAYER = "Set Player", CANCEL = "Cancel", SAVE = "Save", CLOSE = "Close"; // 1599, 1600, 63, 62, 4674
    var DC_TITLE = "Dreamcast Screen", DC_LINE = "Nothing reaches the port until you save.", SHOW = "Show";  // 1601-1603
    var MODES = ["The Adapter" + RSQ + "s Picture", "Profile Name", "Profile Number", "Profile Picture", "Clock", "Play Time", "Chosen Picture"]; // 1604-1610
    var HINT_ADAPTER = "The VMU shows the picture the adapter keeps. PadForge writes nothing, and puts back the picture it found if it wrote one since."; // 1611
    var HINT_PICTURE = "The VMU shows a picture you choose: a BMP or PNG, a VMU Animator .lcd file or a Dreamcast .vms icon. Pictures are cut to 48 by 32 black and white pixels."; // 1617
    var CHOOSE = "Choose Picture" + DOTS, NO_PICTURE = "That file holds no picture PadForge can read.";       // 1618, 1622
    var ST_PLAYER = "The port is now player {0}. It reconnects as a new device.";                              // 1685
    var ST_SCREEN = "Dreamcast screen set to {0}.", ST_READING = "Reading the Controller Pak: ";               // 1686-1687
    var ST_WRITING = "Writing the Controller Pak: ", ST_SAVED = "Saved the Controller Pak to {0}.";            // 1688-1689
    var ST_RESTORED = "Restored the Controller Pak from {0}.", ST_SIZE = "A Controller Pak file is 32,768 bytes. This one is {0}."; // 1690, 1692
    var ST_SETTINGS = "Settings saved to {0}.";                                                                  // 285
    var ASK_TITLE = "Restore Controller Pak", ASK = "Every save on the Controller Pak in port {0} is replaced by the file" + RSQ + "s contents.", ASK_ACTION = "Restore"; // 1673-1675
    var PAK_NAME = "Controller Pak port {0}.mpk";                                                             // 1672
    var VID = 0x16D0, PLAYER1 = 0x0D04;
    // The test port's pak at the start, and the file the restore writes
    // (tools/linux-probe/bliss-standin.py, pattern_initial and pattern_restore).
    function initialByte(i) { return ((i * 37) ^ (i >> 5)) & 0xFF; }
    function restoreByte(i) { return ((i * 53) ^ 0xA5 ^ (i >> 7)) & 0xFF; }
    var startHash = location.hash;
    var plainFetch = window.fetch, ownAnchorClick = HTMLAnchorElement.prototype.click, ownInputClick = HTMLInputElement.prototype.click;
    var offers = [], posts = [], held = null;
    var switchedOn = false, picked0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function fill(f, a, b, c) { return f.replace("{0}", String(a)).replace("{1}", String(b)).replace("{2}", String(c)); }
    function settings() { var r = M.root(); return r && r.Main ? known(r.Main.Settings) : null; }
    function main() { var r = M.root(); return r ? known(r.Main) : null; }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function statusText() { var m = main(); return m && typeof m.StatusText === "string" ? m.StatusText : ""; }
    function playerDlg() { var s = settings(); return s ? known(s.BlissBoxPlayerDialog) : null; }
    function dcDlg() { var s = settings(); return s ? known(s.DreamcastScreenDialog) : null; }
    function asked() { var s = settings(); return s ? known(s.ConfirmDialog) : null; }
    function playerEl() { var d = q(".pr-dialog.bb-player"); return shown(d) ? d : null; }
    function dcEl() { var d = q(".pr-dialog.bb-dreamcast"); return shown(d) ? d : null; }
    function confirmEl() { var d = q(".cf-dialog"); return shown(d) ? d : null; }
    function foot(d) { return qa(".pr-dlg-foot > button", d).filter(shown); }
    function words(d, sel) { var t = q(sel, d); return t ? t.textContent : null; }
    function text(v) { return JSON.stringify(v); }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    function tools() { return qa("#page-devices .dv-settings .dv-tools .dv-device-button").filter(shown); }
    function tool(words) { return tools().filter(function (b) { return b.textContent === words; })[0] || null; }
    async function press(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // A press heard as the one call it sends to obj.
    async function pressCall(el, obj, name, what) {
        var heard = B.asks([name]);
        try {
            await press(el, what);
            await B.waitFor(function () { return heard.got.length > 0; }, 4000, what + "'s call");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === obj.$id, what + " sent " + heard.got.length + " calls");
        return heard.got[0];
    }
    async function statusIs(want, what, ms) {
        var seen = [], last = null;
        await B.waitFor(function () {
            var s = statusText();
            if (s !== last) seen.push(last = s);
            return s === want;
        }, ms || 15000, "the status line " + what).catch(function (e) {
            throw new Error(e.message + ", it read " + text(seen));
        });
    }

    // The files the box offers (shell.js saveTransfer), kept and not
    // saved, and the posts the page makes to /transfer/.
    function watch() {
        HTMLAnchorElement.prototype.click = function () {
            var href = this.getAttribute("href") || "";
            if (href.indexOf("/transfer/") === 0) {
                offers.push({ url: href, name: this.download });
                return;
            }
            return ownAnchorClick.apply(this, arguments);
        };
        window.fetch = function (url, init) {
            var p = plainFetch.apply(window, arguments);
            if (url === "/transfer/" && init && init.method === "POST") {
                var head = init.headers || {};
                var rec = { open: head["X-PadForge-Open"] === "1", name: decodeURIComponent(head["X-PadForge-File"] || ""), status: 0 };
                posts.push(rec);
                p.then(function (r) { rec.status = r.status; }, function () { rec.status = -1; });
                if (held) return held.then(function () { return p; });
            }
            return p;
        };
    }
    function unwatch() {
        HTMLAnchorElement.prototype.click = ownAnchorClick;
        HTMLInputElement.prototype.click = ownInputClick;
        window.fetch = plainFetch;
    }
    // The computer's file picker answered with one file, at once or, with
    // later, when the run calls the answer it returns.
    function answerPicker(file, later) {
        var opened = null;
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownInputClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownInputClick;
            opened = this;
            if (!later) setTimeout(answer, 0);
        };
        function answer() {
            check(!!opened, "the page opened no file picker");
            var dt = new DataTransfer();
            dt.items.add(file);
            opened.files = dt.files;
            opened.dispatchEvent(new Event("change"));
        }
        return answer;
    }
    function bytesOf(f) {
        var b = new Uint8Array(32768);
        for (var i = 0; i < b.length; i++) b[i] = f(i);
        return b;
    }
    // A VMU Animator .lcd file (BlissBoxScreen.cs 25-28 and 78-87): a
    // 20-byte head, then a byte a pixel, 0x08 dark, in four by four squares.
    function lcdFile() {
        var b = new Uint8Array(20 + 48 * 32);
        for (var y = 0; y < 32; y++)
            for (var x = 0; x < 48; x++)
                if ((((x >> 2) + (y >> 2)) & 1) === 0) b[20 + y * 48 + x] = 0x08;
        return new File([b], "squares.lcd", { type: "application/octet-stream" });
    }

    // The port's row, online with its player's ID.
    async function rowOf(vm, player, what) {
        return B.waitFor(function () {
            return list(vm.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.VendorId === VID && r.ProductId === PLAYER1 + player - 1 && rowElOf(r);
            })[0] || null;
        }, 30000, what);
    }
    // The row picked and its tools settled with the controller known.
    async function pick(vm, row, what) {
        if (vm.SelectedDevice !== row || vm.PickedCount !== 1) {
            await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), what);
            await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, what + "'s pick");
        }
        var seen = null;
        await B.waitFor(function () {
            var l = seen = row.BlissBoxLine;
            return vm.ShowDeviceTools === true && row.ShowBlissBoxPlayer === true && row.BlissBoxIdle === true
                && typeof l === "string" && l.indexOf(" " + MID + " firmware ") > 0 && tool(T.player[0]);
        }, 20000, what + "'s tools").catch(function (e) { throw new Error(e.message + ", its line read " + text(seen)); });
        await B.sleep(600);
    }
    // The tools the row shows, each tipped with PadForge's words and on.
    function toolsRead(want, what) {
        var got = tools().map(function (b) { return b.textContent; });
        var mine = got.filter(function (t) { return [T.player[0], T.dreamcast[0], T.backup[0], T.restore[0]].indexOf(t) >= 0; });
        check(mine.length === want.length && want.every(function (k, i) { return mine[i] === T[k][0]; }),
            what + " shows " + text(mine) + " of the Bliss-Box tools");
        want.forEach(function (k) {
            var b = tool(T[k][0]);
            check(b.title === T[k][1], T[k][0] + " is not tipped with PadForge's tooltip");
            check(b.disabled === false, T[k][0] + " is off while the port is idle");
        });
    }

    // The port's tools on again after a job. PadForge sets the row's
    // BlissBoxIdle on the Devices page's tick (InputService.BlissBox.cs
    // 107-111), so a job's end reaches the buttons a tick after its status.
    function blissTools() {
        return tools().filter(function (b) { return [T.player[0], T.dreamcast[0], T.backup[0], T.restore[0]].indexOf(b.textContent) >= 0; });
    }
    async function idleAgain(row, what) {
        await B.waitFor(function () {
            var shownTools = blissTools();
            return row.BlissBoxIdle === true && shownTools.length > 0 && shownTools.every(function (b) { return b.disabled === false; });
        }, 15000, "the port's tools on again " + what);
    }

    // -- Player Number --

    async function openPlayer(vm, row, what) {
        await pressCall(tool(T.player[0]), vm, "BlissBoxPlayer_Click", T.player[0] + " " + what);
        await B.waitFor(function () { return playerDlg() && playerEl(); }, 8000, "the Player Number dialog " + what);
        await B.sleep(300);
        return { d: playerDlg(), el: playerEl() };
    }
    async function playerPick(p, index, what) {
        var sel = q("select.bb-player-select", p.el);
        await B.comboPick(sel, function (o) { return o.textContent === String(index + 1); }, PLAYER_LABEL + " " + what);
        await B.waitFor(function () { return p.d.PlayerBoxSelectedIndex === index && sel.selectedIndex === index; }, 8000, "player " + (index + 1) + " picked " + what);
        check((await B.fresh()).get(p.d.$id, "PlayerBoxSelectedIndex") === index, "a fresh connection reads another player picked " + what);
    }
    async function setPlayer(vm, row, from, to) {
        var p = await openPlayer(vm, row, "for player " + to);
        check(p.d.PlayerBoxSelectedIndex === from - 1, "the dialog opens with player " + (p.d.PlayerBoxSelectedIndex + 1) + ", not " + from);
        await playerPick(p, to - 1, "to set");
        var f = foot(p.el);
        await pressCall(f[1], p.d, "ActionButton_Click", SET_PLAYER + " " + to);
        await B.waitFor(function () { return !playerDlg() && !playerEl(); }, 8000, SET_PLAYER + " to close the dialog");
        await statusIs(fill(ST_PLAYER, to), "after " + SET_PLAYER + " " + to, 20000);
        var next = await rowOf(vm, to, "the port back as player " + to);
        check(next !== row, "the port came back as player " + to + " on its old row");
        return next;
    }

    async function playerChecks(vm, row) {
        B.step("player");
        var p = await openPlayer(vm, row, "first");
        var d = p.d, el = p.el;
        check(d.Title === PLAYER_TITLE && words(el, ".pr-dlg-title") === PLAYER_TITLE, "the dialog is not titled " + PLAYER_TITLE);
        check(d.Subtitle === PLAYER_LINE && words(el, ".pr-dlg-subtitle") === PLAYER_LINE, "the line under the title is not PadForge's in Linux's words");
        var note = q(".bb-figure-note", el);
        check(d.DetailTextVisible === true && d.DetailTextText === row.BlissBoxLine && shown(note) && note.textContent === row.BlissBoxLine,
            "the dialog does not show the port's line");
        var sel = q("select.bb-player-select", el);
        check(list(d.PlayerBoxItems).join(",") === "1,2,3,4" && sel && sel.options.length === 4 && d.PlayerBoxSelectedIndex === 0
            && sel.selectedIndex === 0 && B.comboShows(sel) === "1", "Player does not list 1 to 4 with 1 picked");
        check(words(el, ".bb-player-label") === PLAYER_LABEL, "the row's label is not PadForge's");
        var f = foot(el);
        check(f.length === 2 && f[0].textContent === CANCEL && f[1].textContent === SET_PLAYER && f[1].classList.contains("ember-primary"),
            "the foot is not Cancel then Set Player");
        check(document.activeElement === f[0], "Cancel does not hold the focus as the dialog opens");
        var fr = await B.fresh(), s = settings();
        check(fr.get(s.$id, "BlissBoxPlayerDialog") && fr.get(d.$id, "PlayerBoxSelectedIndex") === 0, "a fresh connection does not read the dialog");
        await playerPick(p, 2, "for the reset");
        var r = q('button[data-setting-label="' + PLAYER_LABEL + '"]', el);
        check(!!r, "the row has no reset");
        await pressCall(r, d, "ResetPlayer_Click", "the player's reset");
        await B.waitFor(function () { return d.PlayerBoxSelectedIndex === 0 && sel.selectedIndex === 0; }, 8000, "the reset to put back player 1");
        out.records.push({ line: 9, file: PLAYER_DLG, check: "Player Number sends BlissBoxPlayer_Click, the box holds the dialog as the settings' "
            + "BlissBoxPlayerDialog and the page shows it with PadForge's title, the line under it with Linux in Windows' place and the port's "
            + "line, read on a fresh connection" });
        out.records.push({ line: 35, file: PLAYER_DLG, check: "Player lists 1 to 4 with the port's player picked, and a pick reaches the box, "
            + "read on a fresh connection" });
        out.records.push({ line: 42, file: PLAYER_DLG, check: "the reset puts back the port's own player" });
        await pressCall(f[0], d, "Cancel", CANCEL);
        await B.waitFor(function () { return !playerDlg() && !playerEl(); }, 8000, "Cancel to close the dialog");
        check((await B.fresh()).get(settings().$id, "BlissBoxPlayerDialog") == null, "a fresh connection still reads the dialog after Cancel");
        check(document.activeElement && document.activeElement.textContent === T.player[0], "the focus did not go back to Player Number");
        p = await openPlayer(vm, row, "for Escape");
        check(await B.press(p.el, "Escape", "the dialog"), "Escape went past the dialog");
        await B.waitFor(function () { return !playerDlg() && !playerEl(); }, 8000, "Escape to close the dialog");
        out.records.push({ line: 18, file: PLAYER_DLG, check: "Cancel holds the focus as the dialog opens, and Cancel and Escape close it with "
            + "nothing sent to the port, and the settings hold no dialog, read on a fresh connection" });
        var two = await setPlayer(vm, row, 1, 2);
        await pick(vm, two, "player 2's row");
        var back = await setPlayer(vm, two, 2, 1);
        out.records.push({ line: 21, file: PLAYER_DLG, check: "Set Player sends ActionButton_Click with player 2 picked: the dialog closes, the "
            + "port takes the player command and comes back as player 2, a new device, and the status line reads PadForge's words. Player 2's "
            + "dialog opens with 2 picked and sets the port back to player 1 the same way" });
        out.records.push({ line: 2790, check: "Player Number shows on a Bliss-Box port's row as a DeviceButton tipped with PadForge's words, on while "
            + "the port runs no job, and opens the Player Number dialog" });
        return back;
    }

    // -- The Controller Pak --

    async function pakChecks(vm, row) {
        B.step("backup");
        var before = offers.length, saw = { reading: false, writing: false, off: false };
        var poll = setInterval(function () {
            var t = statusText();
            if (t.indexOf(ST_READING) === 0) saw.reading = true;
            if (t.indexOf(ST_WRITING) === 0) saw.writing = true;
            if (row.BlissBoxIdle === false && blissTools().every(function (b) { return b.disabled === true; })) saw.off = true;
        }, 20);
        try {
            await pressCall(tool(T.backup[0]), vm, "PakBackup_Click", T.backup[0]);
            await B.waitFor(function () { return offers.length > before; }, 90000, "the file the backup offers");
        } finally {
            clearInterval(poll);
        }
        check(offers.length === before + 1, "the backup offered " + (offers.length - before) + " files");
        var o = offers[offers.length - 1], name = fill(PAK_NAME, 1);
        check(o.name === name, "the backup's file is named " + text(o.name) + ", not " + text(name));
        var r = await plainFetch(o.url, { credentials: "same-origin", cache: "no-store" });
        check(r.status === 200, "the backup's file answered " + r.status);
        var got = new Uint8Array(await r.arrayBuffer()), want = bytesOf(initialByte), bad = -1;
        for (var i = 0; i < want.length && bad < 0; i++) if (got[i] !== want[i]) bad = i;
        check(got.length === 32768 && bad < 0, "the backup's file is " + got.length + " bytes and differs from the port's pak at " + bad);
        await statusIs(fill(ST_SAVED, name), "after the backup");
        out.notes.push("the backup's progress line " + (saw.reading ? "showed" : "did not show") + " while it read");
        check(saw.off, "the port's tools stayed on while the backup ran");
        await idleAgain(row, "after the backup");
        out.records.push({ line: 2800, check: "Back Up Controller Pak shows on an N64 port's row as a DeviceButton tipped with PadForge's words and "
            + "sends PakBackup_Click: the box reads the pak through the port's native channel and offers PadForge's file, named for the port, "
            + "32,768 bytes and the port's pak byte for byte, the port's tools are off while it reads, and the status line reads PadForge's "
            + "words with that name" });

        B.step("restore");
        // A file of the wrong size.
        var p0 = posts.length;
        answerPicker(new File([new Uint8Array(100)], "short.mpk"));
        await pressCall(tool(T.restore[0]), vm, "PakRestore_Click", T.restore[0] + " with a short file");
        check(posts.length === p0 + 1 && posts[p0].open === true && posts[p0].name === "short.mpk", "the short file was not posted for the box to open");
        await statusIs(fill(ST_SIZE, 100), "after a short file");
        check(!asked() && !confirmEl(), "a short file asked the question");
        await idleAgain(row, "after a short file");
        // Another row picked while the press waits for its file: before the
        // file is chosen, then while it is posted.
        var other = list(vm.Devices).filter(function (r) { return r && r !== row && shown(rowElOf(r)); })[0] || null;
        for (var stage = 0; other && stage < 2; stage++) {
            var p2 = posts.length, letGo = null, sent = B.asks(["PakRestore_Click"]);
            var answerNow = answerPicker(new File([bytesOf(restoreByte)], "restore.mpk"), true);
            if (stage === 1) held = new Promise(function (go) { letGo = go; });
            try {
                await press(tool(T.restore[0]), T.restore[0]);
                await B.sleep(200);
                if (stage === 1) {
                    answerNow();
                    await B.waitFor(function () { return posts.length === p2 + 1 && posts[p2].status === 200; }, 8000, "the file's post");
                }
                await press(rowElOf(other).querySelector(".dv-namecell") || rowElOf(other), "another row");
                await B.waitFor(function () { return vm.SelectedDevice === other; }, 8000, "the other row's pick");
                await B.sleep(300);
                if (stage === 0) answerNow();
                else letGo();
                await B.sleep(1500);
            } finally {
                held = null;
                if (letGo) letGo();
                sent.stop();
            }
            check(posts.length === p2 + stage, "a restore left before its file " + (stage ? "posted it again" : "was chosen posted the file"));
            check(sent.got.length === 0, "a restore whose row was left sent PakRestore_Click");
            check(!asked() && !confirmEl(), "a restore whose row was left asked the question");
            await pick(vm, row, "the port's row again");
            await idleAgain(row, "after a restore whose row was left");
        }
        out.notes.push(other ? "a restore whose row was left before the file was chosen posted nothing, and one left while the file was posted sent no press"
            : "the box lists no other device, so no restore was left for another row");
        // The question, canceled, then answered.
        async function ask(answer) {
            var p1 = posts.length, file = new File([bytesOf(restoreByte)], "restore.mpk");
            answerPicker(file);
            var heard = B.asks(["PakRestore_Click"]);
            try {
                await press(tool(T.restore[0]), T.restore[0]);
                await B.waitFor(function () { return heard.got.length > 0; }, 15000, "PakRestore_Click after the post");
            } finally {
                heard.stop();
            }
            check(posts.length === p1 + 1 && posts[p1].status === 200 && posts[p1].open === true, "the file was not posted for the box to open");
            check(heard.got.length === 1 && heard.got[0].arg && typeof heard.got[0].arg.token === "string", "PakRestore_Click carries no token");
            var c = await B.waitFor(confirmEl, 8000, "the question");
            var a = asked();
            check(a && a.Title === ASK_TITLE && words(c, ".pr-dlg-title") === ASK_TITLE && words(c, ".pr-dlg-subtitle") === fill(ASK, 1),
                "the question is not PadForge's");
            check(a.DetailTextVisible === true && a.DetailTextText === "restore.mpk", "the question does not name the file");
            var cf = foot(c);
            check(cf.length === 2 && cf[0].textContent === CANCEL && cf[1].textContent === ASK_ACTION && cf[1].classList.contains("ember-destructive"),
                "the question's foot is not Cancel then Restore in the danger ink");
            check(!!(await B.fresh()).get(settings().$id, "ConfirmDialog"), "a fresh connection does not read the question");
            if (answer) {
                var saw = false, poll = setInterval(function () { if (statusText().indexOf(ST_WRITING) === 0) saw = true; }, 20);
                try {
                    await press(cf[1], ASK_ACTION);
                    await B.waitFor(function () { return !confirmEl() && !asked(); }, 8000, "Restore to close the question");
                    await statusIs(fill(ST_RESTORED, "restore.mpk"), "after the restore", 120000);
                } finally {
                    clearInterval(poll);
                }
                out.notes.push("the restore's progress line " + (saw ? "showed" : "did not show") + " while it wrote");
                await idleAgain(row, "after the restore");
            } else {
                // The status line clears its words by itself five seconds or
                // more after they came, so an empty line is no job.
                var st = statusText(), job = null, look = setInterval(function () {
                    var s = statusText();
                    if (s !== st && s !== "") job = "the status line read " + text(s);
                    if (row.BlissBoxIdle !== true) job = "the port is busy";
                }, 20);
                try {
                    await press(cf[0], CANCEL);
                    await B.waitFor(function () { return !confirmEl() && !asked(); }, 8000, "Cancel to close the question");
                    await B.sleep(1500);
                } finally {
                    clearInterval(look);
                }
                check(job === null && row.BlissBoxIdle === true, "Cancel started a job: " + (job || "the port is busy"));
            }
        }
        await ask(false);
        await ask(true);
        out.records.push({ line: 2805, check: "Restore Controller Pak shows on an N64 port's row as a DeviceButton tipped with PadForge's words, posts "
            + "the file picked for the box to open and sends PakRestore_Click with its token: a file of 100 bytes reads PadForge's words for its "
            + "size, and one of 32,768 bytes asks PadForge's question as the settings' confirm, with the file's name, read on a fresh "
            + "connection. Cancel starts no job, and Restore writes the file and reads PadForge's words with its name" });
    }

    // -- Dreamcast Screen --

    async function openDreamcast(vm, what) {
        await pressCall(tool(T.dreamcast[0]), vm, "DreamcastScreen_Click", T.dreamcast[0] + " " + what);
        await B.waitFor(function () { return dcDlg() && dcEl(); }, 8000, "the Dreamcast Screen dialog " + what);
        await B.sleep(300);
        return { d: dcDlg(), el: dcEl() };
    }
    function modeSelect(el) { return qa("select.bb-select", el)[0]; }
    async function modePick(p, index, what) {
        var sel = modeSelect(p.el);
        await B.comboPick(sel, function (o) { return o.textContent === MODES[index]; }, SHOW + " " + what);
        await B.waitFor(function () { return p.d.ModeBoxSelectedIndex === index && sel.selectedIndex === index; }, 8000, MODES[index] + " picked " + what);
    }
    function previewOf(p) {
        var img = q(".bb-preview-image", p.el);
        return { png: p.d.PreviewPng, img: img };
    }
    async function previewLoaded(p, what) {
        await B.waitFor(function () {
            var v = previewOf(p);
            return typeof v.png === "string" && v.png.indexOf("data:image/png;base64,") === 0 && shown(v.img) && v.img.getAttribute("src") === v.png
                && v.img.complete && v.img.naturalWidth === 48 && v.img.naturalHeight === 32;
        }, 8000, "the preview " + what);
        return p.d.PreviewPng;
    }

    async function dreamcastChecks(vm, row) {
        B.step("dreamcast");
        var p = await openDreamcast(vm, "first"), d = p.d, el = p.el;
        check(d.Title === DC_TITLE && words(el, ".pr-dlg-title") === DC_TITLE, "the dialog is not titled " + DC_TITLE);
        check(words(el, ".pr-dlg-subtitle") === DC_LINE, "the line under the title is not PadForge's");
        var sel = modeSelect(el);
        check(list(d.ModeBoxItems).join("|") === MODES.join("|") && sel.options.length === 7 && d.ModeBoxSelectedIndex === 0
            && B.comboShows(sel) === MODES[0], "Show does not list PadForge's seven modes with the adapter's picked");
        check(words(el, ".bb-mode-label") === SHOW, "Show's label is not PadForge's");
        check(d.HintTextText === HINT_ADAPTER && words(el, ".bb-hint") === HINT_ADAPTER, "the hint is not PadForge's for the adapter's picture");
        check(d.PictureRowVisible === false && !shown(q(".bb-button", el)), "Choose Picture shows for the adapter's picture");
        var first = await previewLoaded(p, "of the adapter's picture");
        // The button for the active profile's picture, which the box is made
        // to show here with a long name.
        var LONG = "Choose Picture for The Long Way Home: Complete Edition, Player Two" + DOTS, ownText = d.ChooseProfilePictureText;
        var own = q(".bb-choose-profile", el);
        M.receive({ op: "change", id: d.$id, prop: "ChooseProfilePictureText", value: LONG });
        M.receive({ op: "change", id: d.$id, prop: "ProfilePicturePanelVisible", value: true });
        await B.waitFor(function () { return shown(own) && own.textContent === LONG && own.title === LONG; }, 2000, "a profile's long name");
        check(own.getBoundingClientRect().width <= 300.5, "the profile's Choose Picture is wider than PadForge's");
        await B.cutOnPhone(own, q(".bb-choose-profile-text", own), "the profile's Choose Picture");
        M.receive({ op: "change", id: d.$id, prop: "ProfilePicturePanelVisible", value: false });
        M.receive({ op: "change", id: d.$id, prop: "ChooseProfilePictureText", value: ownText });
        var f = foot(el);
        check(f.length === 2 && f[0].textContent === CANCEL && f[1].textContent === SAVE && f[1].classList.contains("ember-primary"),
            "the foot is not Cancel then Save");
        check(!!(await B.fresh()).get(settings().$id, "DreamcastScreenDialog"), "a fresh connection does not read the dialog");
        out.records.push({ line: 9, file: DC_DLG, check: "Dreamcast Screen sends DreamcastScreen_Click, the box holds the dialog as the settings' "
            + "DreamcastScreenDialog and the page shows it with PadForge's title and the line under it, read on a fresh connection" });
        out.records.push({ line: 37, file: DC_DLG, check: "the preview shows the VMU's 48 by 32 pixels, drawn on the box from the port's own "
            + "picture, read from report 24" });

        await modePick(p, 6, "for a picture");
        await B.waitFor(function () { return d.PictureRowVisible === true && d.HintTextText === HINT_PICTURE && words(el, ".bb-hint") === HINT_PICTURE; },
            8000, "Chosen Picture's row and hint");
        var choose = qa(".bb-button", el).filter(function (b) { return shown(b) && b.textContent === CHOOSE; })[0];
        check(!!choose, "Choose Picture does not show for Chosen Picture");
        out.records.push({ line: 53, file: DC_DLG, check: "Show lists PadForge's seven modes with the saved one picked, and Chosen Picture shows "
            + "its hint and Choose Picture" });
        // A file PadForge cannot read: the notice over the dialog.
        answerPicker(new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], "broken.png", { type: "image/png" }));
        await press(choose, CHOOSE + " with a broken file");
        var n = await B.waitFor(confirmEl, 15000, "the notice for a broken file");
        var a = asked();
        check(a && words(n, ".pr-dlg-title") === DC_TITLE && words(n, ".pr-dlg-subtitle") === NO_PICTURE, "the notice is not PadForge's");
        var nf = foot(n);
        check(nf.length === 1 && nf[0].textContent === CLOSE, "the notice's foot is not one Close");
        var over = n.closest(".pr-dialog-layer"), under = el.closest(".pr-dialog-layer");
        check(!!over && !!under && (under.compareDocumentPosition(over) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 && under.hasAttribute("inert"),
            "the notice is not over the dialog");
        await press(nf[0], CLOSE);
        await B.waitFor(function () { return !confirmEl() && !asked(); }, 8000, "Close to close the notice");
        check(dcDlg() === d && dcEl() === el && d.PreviewPng === first, "the broken file closed the dialog or changed the preview");
        out.records.push({ line: 61, file: DC_DLG, check: "Choose Picture posts the file picked for the box to open: a file PadForge cannot read "
            + "shows PadForge's notice over the dialog, whose Close leaves the dialog as it was, and a VMU Animator .lcd file changes the preview" });
        // The .lcd file.
        answerPicker(lcdFile());
        var heard = B.asks(["ChoosePicture_Click"]);
        try {
            await press(choose, CHOOSE);
            await B.waitFor(function () { return heard.got.length > 0; }, 15000, "ChoosePicture_Click after the post");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].arg && list(heard.got[0].arg.tokens).length === 1, "ChoosePicture_Click carries no token");
        await B.waitFor(function () { return d.PreviewPng && d.PreviewPng !== first; }, 8000, "the preview of the .lcd file");
        await previewLoaded(p, "of the .lcd file");
        // The port's first picture: PadForge's lines write the mode's words
        // and then, on the service's next pass, copy the adapter's own
        // picture into the settings and save them at once
        // (DreamcastScreenService.cs 213 and 319-327), which writes the
        // save's words over the status (SettingsService.cs 5448-5453 and
        // 5581-5582). Both can land within one of the kit's polls, so the
        // status is watched from the press, and the save's words stand for
        // the mode's here. The dialog opened again shows that the Save's
        // lines ran.
        // The line has to be empty before the press. Words it already held,
        // such as an earlier save's, would come again with no change for the
        // page to see.
        await B.waitFor(function () { return statusText() === ""; }, 15000, "the status line to clear before Save");
        var screenWords = fill(ST_SCREEN, MODES[6]), savedWords = fill(ST_SETTINGS, "PadForge.xml"), seen = [], last = statusText();
        var watchStatus = setInterval(function () {
            var s = statusText();
            if (s !== last) seen.push(last = s);
        }, 5);
        try {
            await pressCall(f[1], d, "SaveButton_Click", SAVE);
            await B.waitFor(function () { return !dcDlg() && !dcEl(); }, 8000, "Save to close the dialog");
            await B.waitFor(function () { return seen.indexOf(screenWords) >= 0 || seen.indexOf(savedWords) >= 0; }, 15000,
                "the status line after Save").catch(function (e) { throw new Error(e.message + ", it read " + text(seen)); });
        } finally {
            clearInterval(watchStatus);
        }
        out.notes.push("the first picture's Save read " + text(seen) + " on the status line");
        // Time for the port to take the picture (BlissBoxSession.cs 74-79,
        // a write a second at the most).
        await B.sleep(4000);
        p = await openDreamcast(vm, "again");
        check(p.d.ModeBoxSelectedIndex === 6 && p.d.PictureRowVisible === true, "the dialog opened again does not show Chosen Picture");
        var again = await previewLoaded(p, "opened again");
        check(again !== first, "the dialog opened again shows the adapter's picture");
        await modePick(p, 0, "to put back the adapter's picture");
        await pressCall(foot(p.el)[1], p.d, "SaveButton_Click", SAVE + " for the adapter's picture");
        await B.waitFor(function () { return !dcDlg() && !dcEl(); }, 8000, "Save to close the dialog again");
        await statusIs(fill(ST_SCREEN, MODES[0]), "after the adapter's picture");
        await B.sleep(4000);
        out.records.push({ line: 20, file: DC_DLG, check: "Save closes the dialog and the status line reads PadForge's words with the mode's name: "
            + "Chosen Picture writes the .lcd file's picture to the port and keeps it for the port, shown when the dialog opens again, and The "
            + "Adapter's Picture writes back the port's own. On the port's first picture PadForge's save of the adapter's own picture writes its "
            + "words over the mode's" });
        p = await openDreamcast(vm, "for Cancel");
        await pressCall(foot(p.el)[0], p.d, "Cancel", CANCEL);
        await B.waitFor(function () { return !dcDlg() && !dcEl(); }, 8000, "Cancel to close the dialog");
        check((await B.fresh()).get(settings().$id, "DreamcastScreenDialog") == null, "a fresh connection still reads the dialog after Cancel");
        out.records.push({ line: 18, file: DC_DLG, check: "Cancel closes the dialog, and the settings hold none, read on a fresh connection" });
        out.records.push({ line: 2795, check: "Dreamcast Screen shows on a Dreamcast port's row as a DeviceButton tipped with PadForge's words, on "
            + "while the port runs no job, and opens the Dreamcast Screen dialog" });
    }

    // -- Read Arrows One by One (DevicesPage.xaml 2706-2718) --

    function arrowsSwitch() {
        return qa("#page-devices .dv-settings .dv-settings-switch").filter(function (s) {
            var i = q("input", s);
            return shown(s) && i && i.getAttribute("aria-label") === ARROWS;
        })[0] || null;
    }
    function arrowsLabel() {
        return qa("#page-devices .dv-settings .dv-settings-label").filter(function (l) { return shown(l) && l.textContent === ARROWS; })[0] || null;
    }
    function arrowsReset() {
        return qa('#page-devices .dv-settings button[data-setting-label="' + ARROWS + '"]').filter(shown)[0] || null;
    }
    // The port's raw button 10, the first arrow button of a 3.x
    // PlayStation pad (BlissBoxControllers.cs 117), where the poll's Up
    // lands (BlissBoxRuntime.cs 277-291).
    function rawUp(vm) {
        var b = list(vm.RawButtons).filter(function (x) { return x && x.Index === 10; })[0];
        return b ? b.IsPressed === true : null;
    }
    // The page's set of the row's value and its call of the handler, in the
    // order they leave for the box.
    function order(row) {
        var model = window.padforge.model, ownSet = model.set, ownInvoke = model.invoke, got = [];
        model.set = function (obj, prop, value) {
            if (obj === row && prop === "BlissBoxNativeArrows") got.push("set " + value);
            return ownSet.apply(this, arguments);
        };
        model.invoke = function (obj, command) {
            if (command === "NativeArrows_Click") got.push("invoke");
            return ownInvoke.apply(this, arguments);
        };
        return { got: got, stop: function () { model.set = ownSet; model.invoke = ownInvoke; return got; } };
    }
    // The switch pressed: PadForge's CheckBox sets the row's value through
    // its TwoWay binding before its Click runs NativeArrows_Click
    // (DevicesPage.xaml 2712-2716), whose action stores the row's value for
    // the port (MainWindow.BlissBox.cs 159-165).
    async function flip(row, want, what) {
        var o = order(row);
        try {
            await press(arrowsSwitch(), what);
            await B.waitFor(function () { return o.got.indexOf("invoke") >= 0 && o.got.join(" ").indexOf("set ") >= 0; }, 4000, what + "'s set and call");
            await B.sleep(300);
        } finally {
            o.stop();
        }
        check(o.got.length === 2 && o.got[0] === "set " + want && o.got[1] === "invoke",
            what + " sent " + text(o.got) + " to the box, where PadForge sets the row's value before its Click runs");
    }
    async function upIs(vm, want, what) {
        var seen = null;
        await B.waitFor(function () { return (seen = rawUp(vm)) === want; }, 8000, "the port's raw button 10 " + what).catch(function (e) {
            throw new Error(e.message + ", it read " + text(seen));
        });
    }

    var arrowsRow = null;
    async function arrowsChecks(vm, row) {
        B.step("arrows");
        arrowsRow = row;
        check(row.ShowNativeArrows === true, "the row does not show " + ARROWS + " for a 3.x PlayStation digital pad");
        var lab = arrowsLabel(), sw = arrowsSwitch(), reset = arrowsReset();
        check(!!lab && lab.title === ARROWS_TIP, "the row's label is not PadForge's words with its tooltip");
        check(!!sw && sw.title === ARROWS_TIP && !!reset, "the row's switch or its reset is missing");
        var input = q("input", sw);
        check(row.BlissBoxNativeArrows !== true && input.checked === false, "the switch starts on");
        await B.sleep(1500);
        check(rawUp(vm) === false, "the port's raw button 10 reads " + text(rawUp(vm)) + " with the switch off, while the pad holds Up");
        await flip(row, true, ARROWS + " on");
        check(row.BlissBoxNativeArrows === true && input.checked === true, "the switch did not turn on");
        await upIs(vm, true, "pressed by the poll's Up");
        check((await B.fresh()).get(row.$id, "BlissBoxNativeArrows") === true, "a fresh connection reads the switch off");
        await flip(row, false, ARROWS + " off");
        await upIs(vm, false, "at rest with the switch off");
        out.records.push({ line: 2701, check: ARROWS + " shows on a 3.x PlayStation digital port's row, labeled and tipped with PadForge's words, "
            + "and its switch sets the row's value and then sends NativeArrows_Click: on, the box polls the pad through the port's native channel "
            + "framed for firmware 3 and the pad's Up reads on the port's raw button 10, read on a fresh connection, and off, the button rests" });
        await flip(row, true, ARROWS + " on for the reset");
        await upIs(vm, true, "pressed again");
        var heard = B.asks(["ResetSelectedDeviceSettingCommand", "NativeArrows_Click"]);
        try {
            await press(reset, ARROWS + "'s reset");
            await B.waitFor(function () { return row.BlissBoxNativeArrows === false && input.checked === false; }, 8000, "the reset to turn the switch off");
        } finally {
            heard.stop();
        }
        await upIs(vm, false, "at rest after the reset");
        out.notes.push("the reset sent " + text(heard.got.map(function (g) { return g.command; })));
        out.records.push({ line: 2701, check: ARROWS + "'s reset turns the switch off, and the box stops the poll, so the port's raw button 10 rests" });
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { var s = settings(); return s && devices() && typeof s.BlissBoxEnabled === "boolean"; }, 20000, "the graph");
        check(!playerDlg() && !dcDlg() && !asked(), "the run starts with a dialog open");
        if (settings().BlissBoxEnabled !== true) {
            M.set(settings(), "BlissBoxEnabled", true);
            switchedOn = true;
            await B.waitFor(function () { return settings().BlissBoxEnabled === true; }, 8000, "Read Bliss-Box Adapters on");
        }
        location.hash = "#/devices";
        var vm = devices();
        picked0 = vm.SelectedDevice || null;
        var row = await rowOf(vm, 1, "the port's row drawn");
        watch();
        await pick(vm, row, "the port's row");
        var line = fill(LINE, 1, NAMES[phase], FIRMWARES[phase]);
        check(row.BlissBoxLine === line, "the port's line reads " + text(row.BlissBoxLine));
        if (phase === "n64") {
            check(row.ShowControllerPak === true && row.ShowDreamcastScreen !== true, "the N64 port's row flags are not the pak's");
            toolsRead(["player", "backup", "restore"], "the N64 port's row");
            await pakChecks(vm, row);
            row = await playerChecks(vm, row);
        } else if (phase === "arrows") {
            check(row.ShowDreamcastScreen !== true && row.ShowControllerPak !== true, "the PlayStation port's row flags are not its own");
            toolsRead(["player"], "the PlayStation port's row");
            await arrowsChecks(vm, row);
        } else {
            check(row.ShowDreamcastScreen === true && row.ShowControllerPak !== true, "the Dreamcast port's row flags are not the screen's");
            toolsRead(["player", "dreamcast"], "the Dreamcast port's row");
            await dreamcastChecks(vm, row);
        }
        out.notes.push("the port's line reads " + text(line) + " and its row showed only the tools its controller takes");
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            unwatch();
            if (arrowsRow && arrowsRow.BlissBoxNativeArrows === true && devices()) {
                M.set(arrowsRow, "BlissBoxNativeArrows", false);
                M.invoke(devices(), "NativeArrows_Click");
            }
            if (asked()) M.invoke(asked(), "Cancel");
            await B.sleep(300);
            if (playerDlg()) M.invoke(playerDlg(), "Cancel");
            if (dcDlg()) M.invoke(dcDlg(), "Cancel");
            await B.waitFor(function () { return !playerDlg() && !dcDlg() && !asked(); }, 8000, "the dialogs to close in the clean-up");
            if (switchedOn) {
                M.set(settings(), "BlissBoxEnabled", false);
                await B.waitFor(function () { return settings().BlissBoxEnabled === false; }, 8000, "Read Bliss-Box Adapters back off");
            }
            var dv = devices();
            if (dv && picked0 && list(dv.Devices).indexOf(picked0) >= 0) M.invoke(dv, "SetPicked", [picked0]);
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
