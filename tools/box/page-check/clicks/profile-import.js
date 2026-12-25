// Checks Import Profile (Views/ImportConfigDialog.xaml) on a box. Files
// dropped on the Profiles page's cards (ProfilesPage.xaml 245-249) go to
// the box one at a time, each posted to /transfer/ and handed to
// ImportDroppedFiles, which runs PadForge's drop on
// it (ProfilesPage.xaml.cs 218-225, MainWindow.xaml.cs 7268-7303 at bb59658c8). A
// DS4Windows file opens Import Profile, and the page shows the dialog a
// fresh connection reads from the box. Cancel and Escape close it with
// nothing imported, and the next file of the same drop then opens its own
// dialog (model/Profiles.cs, CloseImport). Import adds the profile under
// the file's name (Ds4WindowsTranslator.cs 67) without loading it
// (ImportConfigDialog.xaml.cs 194, MainWindow.xaml.cs 7454-7471), so
// nothing here loads a profile. The files are made here as PadForge's own
// test writes one (Ds4WindowsImportTests.cs 30-44), with the one line its
// MaxOutput_CapsTheStick test reads (602-611). A drop that holds DS4Windows'
// Actions.xml beside a profile that uses one of its special actions sends
// that file first, so that the profile finds the action
// (model/ImportNotes.cs). The imported profile is
// deleted at the end, whatever happened before. The notes name no profile
// but the test's own.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ImportConfigDialog.xaml");
    var NAME1 = "page-check import", NAME2 = "page-check import 2";
    var FILE1 = NAME1 + ".xml", FILE2 = NAME2 + ".xml", NOTES = "page-check notes.txt";
    var XML = "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<DS4Windows app_version=\"3.2.19\" config_version=\"5\">"
        + "<TouchpadOutputMode>Controls</TouchpadOutputMode><LSDeadZone>0</LSDeadZone><RSDeadZone>0</RSDeadZone>"
        + "<LSAntiDeadZone>0</LSAntiDeadZone><RSAntiDeadZone>0</RSAntiDeadZone>"
        + "<GyroMouseStickOutputStick>RightStick</GyroMouseStickOutputStick>"
        + "<GyroMouseStickOutputStickAxes>XY</GyroMouseStickOutputStickAxes>"
        + "<LightbarMode>Passthru</LightbarMode><LSMaxOutput>90</LSMaxOutput></DS4Windows>";
    var FILE3 = "page-check import 3.xml", ACTIONS = "Actions.xml", TEXTS = {};
    TEXTS[FILE3] = XML.replace("</DS4Windows>", "<ProfileActions>Reload</ProfileActions></DS4Windows>");
    TEXTS[ACTIONS] = "<Actions><Action Name=\"Reload\"><Trigger>Cross/L1</Trigger><Type>Macro</Type><Details>82/82</Details><Extras></Extras></Action></Actions>";
    // The line under the title, from Import_Source_Format and
    // Import_ProfileName_Format (Strings.resx 6494-6495 at bb59658c8) as the dialog
    // joins them (ImportConfigDialog.xaml.cs 62-71), and the message line
    // after an import, Status_WorkshopImported_Format (5067).
    var LQ = String.fromCharCode(0x201C), RQ = String.fromCharCode(0x201D);
    function sourceLine(file, name) { return file + ", a DS4Windows file. It becomes the profile " + name + "."; }
    function importedLine(name, d) {
        return "Imported " + LQ + name + RQ + ": " + d.StatCleanNumText + " clean, " + d.StatPartialNumText + " partial, "
            + d.StatSkippedNumText + " skipped";
    }
    // The look the page gives a count's tile, by its number's brush
    // (pages/profiles.js, TILE_LOOKS).
    var LOOKS = { WaitBrush: "wait", TextFillColorTertiaryBrush: "zero", TextFillColorPrimaryBrush: "count" };
    var base = -1, posts = [], sent = 0, plainFetch = window.fetch, asked = null, heard = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : ""; }
    function words(n) { return n ? n.textContent : null; }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function items() { var s = settings(); return list(s && s.ProfileItems); }
    function named(name) { return items().filter(function (p) { return p && p.Name === name; }); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function each(f, v) { return list(deref(f, v)).map(function (x) { return deref(f, x) || {}; }); }
    function importFrame() { return document.querySelector(".pr-dialog.pr-import"); }

    // What the box holds, on a fresh connection.
    async function boxState() {
        var f = await B.fresh();
        var s = settings();
        return {
            f: f,
            d: deref(f, f.get(s.$id, "ImportConfigDialog")),
            items: each(f, f.get(s.$id, "ProfileItems")),
            active: f.get(s.$id, "ActiveProfileInfo")
        };
    }
    function count(got, name) { return got.items.filter(function (p) { return p.Name === name; }).length; }

    // The posts the page makes to /transfer/, each with the name it sent
    // and the box's answer.
    function watchPosts() {
        window.fetch = function (url, init) {
            var p = plainFetch.apply(window, arguments);
            if (url === "/transfer/" && init && init.method === "POST") {
                var rec = { name: init.headers ? init.headers["X-PadForge-File"] : null, status: 0 };
                posts.push(rec);
                p.then(function (r) { rec.status = r.status; }, function () { rec.status = -1; });
            }
            return p;
        };
    }

    // Files as the browser hands a drop's files to the page, made here.
    function filesOf(names) {
        var dt = new DataTransfer();
        names.forEach(function (n) {
            var notes = n === NOTES;
            dt.items.add(new File([notes ? "notes" : TEXTS[n] || XML], n, { type: notes ? "text/plain" : "text/xml" }));
        });
        return dt;
    }
    function raise(type, target, dt, related) {
        var r = target.getBoundingClientRect();
        var e = new DragEvent(type, {
            bubbles: true, cancelable: true, composed: true, dataTransfer: dt, relatedTarget: related || null,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
        });
        target.dispatchEvent(e);
        return e;
    }
    function outline() {
        var o = document.querySelector(".pr-drop-overlay");
        if (!o) throw new Error("the page has no drop outline");
        return o;
    }

    // A drop on a card as the browser raises one: dragenter and dragover
    // on the card, then drop. The page takes a drag that carries files and
    // shows its outline until the drop.
    function drop(names, what) {
        var card = B.reachable(document.querySelector(".pr-card"), "a card");
        var dt = filesOf(names);
        sent += names.filter(function (n) { return n !== NOTES; }).length;
        var enter = raise("dragenter", card, dt), over = raise("dragover", card, dt);
        if (!enter.defaultPrevented || !over.defaultPrevented) throw new Error("the page did not take " + what + "'s drag");
        if (!shown(outline())) throw new Error("the outline does not show while " + what + " is over the cards");
        var dropped = raise("drop", card, dt);
        if (!dropped.defaultPrevented) throw new Error("the page left " + what + "'s drop to the browser");
        if (shown(outline())) throw new Error("the outline stayed after " + what + "'s drop");
    }

    async function opened(file) {
        return B.waitFor(function () {
            var frame = importFrame();
            return frame && words(frame.querySelector(".pr-imp-file")) === file ? frame : null;
        }, 20000, "Import Profile for " + file);
    }
    async function closed(what) {
        await B.waitFor(function () { return !document.querySelector(".pr-dialog"); }, 8000, "Import Profile to close after " + what);
    }

    function footButton(name) {
        var frame = importFrame();
        var all = frame ? frame.querySelectorAll(".pr-dlg-foot button") : [];
        for (var i = 0; i < all.length; i++) if (words(all[i]) === name) return all[i];
        throw new Error("Import Profile's foot has no " + name);
    }

    function invoked(command) { return asked.got.filter(function (a) { return a.command === command; }); }

    // The page's dialog against the box's, read on a fresh connection.
    function matches(got, file, name) {
        var f = got.f, d = got.d;
        var frames = document.querySelectorAll(".pr-dialog");
        if (frames.length !== 1 || frames[0] !== importFrame()) throw new Error("the page does not show one Import Profile");
        var frame = frames[0];
        function q(sel) { return frame.querySelector(sel); }
        function all(sel) { return Array.prototype.slice.call(frame.querySelectorAll(sel)); }
        if (words(q(".pr-dlg-title")) !== "Import Profile") throw new Error("the title does not read Import Profile");

        var said = each(f, d.SourceTextInlines).map(function (r) { return text(r.Text); }).join("");
        if (said !== sourceLine(file, name)) throw new Error("the box's line under the title is not PadForge's for " + file);
        if (words(q(".pr-dlg-subtitle")) !== said) throw new Error("the page's line under the title is not the box's");
        var fileRun = q(".pr-imp-file");
        if (words(fileRun) !== file || getComputedStyle(fileRun).fontSize !== "13px") throw new Error("the file's name is not set apart at 13");

        var tiles = all(".pr-imp-tile");
        var nums = [d.StatCleanNumText, d.StatPartialNumText, d.StatSkippedNumText];
        var keys = [d.StatCleanNumForeground, d.StatPartialNumForeground, d.StatSkippedNumForeground];
        if (tiles.length !== 3) throw new Error("the page shows " + tiles.length + " counts, not 3");
        tiles.forEach(function (t, i) {
            if (words(t.querySelector(".pr-imp-num")) !== text(nums[i])) throw new Error("count " + (i + 1) + " is not the box's");
            if (!LOOKS[keys[i]] || !t.classList.contains(LOOKS[keys[i]])) throw new Error("count " + (i + 1) + " does not wear the look of the box's brush");
        });
        // PadForge's test reads one binding that needs a look from this
        // file (Ds4WindowsImportTests.cs 609-610), a Partial
        // (Ds4WindowsTranslator.cs 492).
        if (d.StatPartialNumText !== "1" || d.StatSkippedNumText !== "0")
            throw new Error("the box counts " + d.StatPartialNumText + " partial and " + d.StatSkippedNumText + " skipped, not PadForge's 1 and 0");

        var look = each(f, d.NeedsLookListItems), boxes = all(".pr-imp-look .pr-imp-wait");
        if (look.length !== 1 || boxes.length !== 1) throw new Error("the box lists " + look.length + " and the page " + boxes.length + " bindings that need a look, not 1");
        look.forEach(function (r, i) {
            var row = boxes[i], asides = row.querySelectorAll(".pr-imp-aside");
            if (words(row.querySelector(".pr-imp-source")) !== text(r.Source) || words(asides[0]) !== text(r.Arrow)
                || words(asides[1]) !== text(r.Target) || words(row.querySelector(".pr-imp-detail")) !== text(r.Detail))
                throw new Error("the binding that needs a look does not read as the box's");
        });
        if (shown(q(".pr-imp-look")) !== (d.NeedsLookBlockVisible === true)) throw new Error("Needs a Look shows where the box's does not, or hides where it shows");

        var clean = each(f, d.CleanListItems), cells = all(".pr-imp-clean .pr-imp-cell");
        if (clean.length !== cells.length) throw new Error("the box lists " + clean.length + " clean bindings and the page " + cells.length);
        clean.forEach(function (r, i) {
            if (words(cells[i].querySelector(".pr-imp-from")) !== text(r.Source) || words(cells[i].querySelector(".pr-imp-to")) !== text(r.Target))
                throw new Error("clean binding " + (i + 1) + " does not read as the box's");
        });
        if (shown(q(".pr-imp-clean")) !== (d.CleanBlockVisible === true)) throw new Error("Imported Cleanly shows where the box's does not, or hides where it shows");

        var note = q(".pr-imp-note");
        if (words(note) !== text(d.NoteTextText) || shown(note) !== (d.NoteTextVisible === true)) throw new Error("the note is not the box's");
        var go = footButton("Import");
        if (go.disabled !== (d.ImportButtonIsEnabled !== true)) throw new Error("Import's state is not the box's");
        if (d.ImportButtonIsEnabled !== true) throw new Error("the box has nothing to import from " + file);
        if (document.activeElement !== go) throw new Error("Import does not have the focus");
        return clean.length;
    }

    // The test profile's delete, through the card's menu and the confirm
    // (profile-dialog.js).
    function cardOf(name) {
        var cards = document.querySelectorAll(".pr-card");
        for (var i = 0; i < cards.length; i++) if (words(cards[i].querySelector(".pr-name")) === name) return cards[i];
        return null;
    }
    async function remove(name) {
        var card = await B.waitFor(function () { return cardOf(name); }, 8000, "the test profile's card");
        var more = card.querySelector(".pr-more");
        B.reachable(more, "the card's More");
        more.focus();
        B.click(more, "the card's More");
        var entry = await B.waitFor(function () {
            var all = document.querySelectorAll(".pr-menu-popup .pr-menu-item");
            for (var i = 0; i < all.length; i++) {
                if (words(all[i]) !== "Delete") continue;
                var panel = all[i].closest(".pr-menu");
                return panel && panel.getAnimations().length === 0 ? all[i] : null;
            }
            return null;
        }, 3000, "the menu's Delete");
        B.click(entry, "the menu's Delete");
        var yes = await B.waitFor(function () {
            var all = document.querySelectorAll(".cf-dialog .pr-dlg-foot button");
            for (var i = 0; i < all.length; i++) if (words(all[i]) === "Delete") return all[i];
            return null;
        }, 3000, "the confirm's Delete");
        B.click(yes, "the confirm's Delete");
        await B.waitFor(function () { return named(name).length === 0; }, 8000, "the test profile's removal");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var s = settings(); return s && Array.isArray(s.ProfileItems) && document.querySelector(".pr-card"); }, 20000, "the Profiles page with the box's profiles");
        var s0 = settings();
        if (s0.ImportConfigDialog || s0.ProfileDialog || s0.CopyFromDialog) throw new Error("the box has a dialog open before the run");
        if (named(NAME1).length || named(NAME2).length) throw new Error("a test profile is left from an earlier run");
        var page = M.root().ProfilesPage;
        if (!page || page.$id === undefined) throw new Error("the box sends no ProfilesPage");
        var start = await boxState();
        base = start.items.length;
        out.notes.push("the box lists " + base + " profiles before the run");
        watchPosts();
        asked = B.asks(["ImportDroppedFiles", "Import_Click", "Cancel"]);

        // The outline: a drag that carries a file shows it over the cards,
        // and it goes when the drag leaves them. A drag of words shows
        // nothing and is left to the browser.
        B.step("the outline");
        var card = B.reachable(document.querySelector(".pr-card"), "a card");
        var dt = filesOf([FILE1]);
        raise("dragenter", card, dt);
        if (!shown(outline())) throw new Error("the outline does not show when a file comes over the cards");
        raise("dragleave", card, dt, document.body);
        if (shown(outline())) throw new Error("the outline stayed after the drag left the cards");
        var plain = new DataTransfer();
        plain.setData("text/plain", "words");
        if (raise("dragenter", card, plain).defaultPrevented || shown(outline())) throw new Error("the page took a drag of words");
        raise("dragleave", card, plain, document.body);

        // One file dropped: Import Profile opens as the box has it. Cancel.
        B.step("one file, then Cancel");
        drop([FILE1], "one file");
        await opened(FILE1);
        await B.waitFor(function () { return posts.length === 1 && posts[0].status === 200; }, 8000, "the file's post");
        if (posts[0].name !== encodeURIComponent(FILE1)) throw new Error("the post names the file as " + posts[0].name);
        var drops = invoked("ImportDroppedFiles");
        if (drops.length !== 1 || drops[0].id !== page.$id || !drops[0].arg || typeof drops[0].arg.token !== "string")
            throw new Error("the page did not hand the box's token to ImportDroppedFiles once");
        var got = await boxState();
        if (!got.d) throw new Error("a fresh connection sees no Import Profile open");
        var cleanCount = matches(got, FILE1, NAME1);
        var first = got.d.$id;
        B.click(footButton("Cancel"), "Cancel");
        await closed("Cancel");
        if (invoked("Cancel").length !== 1 || invoked("Cancel")[0].id !== first) throw new Error("Cancel did not invoke Cancel on the dialog");
        got = await boxState();
        if (got.d) throw new Error("a fresh connection still sees Import Profile open after Cancel");
        if (got.items.length !== base || count(got, NAME1)) throw new Error("Cancel changed the profiles");
        out.notes.push("the dialog listed " + cleanCount + " clean bindings and the one Partial binding PadForge's test reads");

        // Three files dropped at once: the notes file is not posted, the
        // first file's dialog opens, and the second waits for it. Escape
        // closes the first with nothing imported, and the second's opens.
        B.step("two files and a note, then Escape");
        drop([FILE1, NOTES, FILE2], "three files");
        await opened(FILE1);
        await B.waitFor(function () { return posts.length === 3 && posts[2].status === 200 && invoked("ImportDroppedFiles").length === 3; }, 15000, "the second file's post");
        if (posts[1].status !== 200 || posts[1].name !== encodeURIComponent(FILE1) || posts[2].name !== encodeURIComponent(FILE2))
            throw new Error("the posts are not the two files in drop order");
        got = await boxState();
        if (!got.d || each(got.f, got.d.SourceTextInlines).map(function (r) { return text(r.Text); }).join("") !== sourceLine(FILE1, NAME1))
            throw new Error("the second file took the first's place before the first's dialog closed");
        var second = got.d.$id;
        await B.press(footButton("Import"), "Escape", "Import");
        await opened(FILE2);
        if (invoked("Cancel").length !== 2 || invoked("Cancel")[1].id !== second) throw new Error("Escape did not invoke Cancel on the dialog");
        got = await boxState();
        if (!got.d) throw new Error("a fresh connection sees no dialog for the second file");
        if (got.items.length !== base || count(got, NAME1)) throw new Error("Escape changed the profiles");
        matches(got, FILE2, NAME2);
        var expected = importedLine(NAME2, got.d);
        out.notes.push("the drop posted 2 files of 3 and left the notes file out");
        out.records.push({ line: 23, check: "Cancel and Escape invoke Cancel on Import Profile: the box closes it with no profile added, read on a fresh connection, and the next file of the same drop then opens its own dialog" });

        // Import adds the profile, closes the dialog and says so on the
        // message line.
        B.step("Import");
        heard = B.tap(M.root().Main.$id, ["StatusText"]);
        var go = footButton("Import");
        B.click(go, "Import");
        await closed("Import");
        await B.waitFor(function () { return words(document.getElementById("message-line")) === expected; }, 4000, "the message line to read the import");
        var said = heard.stop();
        heard = null;
        if (!said.some(function (c) { return c.value === expected; })) throw new Error("the box's message line did not read the import");
        var calls = invoked("Import_Click");
        if (calls.length !== 1 || calls[0].id === undefined) throw new Error("Import did not invoke Import_Click once");
        got = await boxState();
        if (got.d) throw new Error("a fresh connection still sees Import Profile open after Import");
        if (got.items.length !== base + 1 || count(got, NAME2) !== 1 || count(got, NAME1)) throw new Error("Import did not add one profile under the second file's name");
        // The profile in force, ActiveProfileInfo, which Import leaves as it
        // was (ImportConfigDialog.xaml.cs 194, MainWindow.xaml.cs 7494).
        var kept = start.active !== undefined;
        if (kept && got.active !== start.active) throw new Error("Import changed the profile in force");
        if (!kept) out.notes.push("the box sends no ActiveProfileInfo, so the profile in force was not read");
        await B.waitFor(function () { return cardOf(NAME2); }, 8000, "the imported profile's card");
        if (named(NAME2).length !== 1) throw new Error("the page lists the imported profile " + named(NAME2).length + " times");
        out.records.push({ line: 25, check: "Import invokes Import_Click: the box adds one profile under the dropped file's name" + (kept ? " and leaves the profile in force" : "")
            + ", read on a fresh connection, closes the dialog and reads the import's counts on the message line the page shows" });

        // A profile that uses a special action, dropped ahead of the file
        // that holds it.
        B.step("a profile and its Actions.xml");
        drop([FILE3, ACTIONS], "a profile and its Actions.xml");
        await opened(FILE3);
        var last = posts.slice(-2).map(function (rec) { return rec.name; }).join(" ");
        if (last !== ACTIONS + " " + encodeURIComponent(FILE3)) throw new Error("the page sent " + last + ", not Actions.xml first");
        got = await boxState();
        var lines = each(got.f, got.d.CleanListItems).concat(each(got.f, got.d.NeedsLookListItems)).map(function (r) { return text(r.Source) + " " + text(r.Target); });
        if (got.d.StatSkippedNumText !== "0" || !lines.some(function (l) { return l.indexOf("Reload") >= 0; }))
            throw new Error("the profile did not find its special action: " + got.d.StatSkippedNumText + " skipped, " + lines.join("; "));
        B.click(footButton("Cancel"), "Cancel");
        await closed("Cancel");
        out.notes.push("Actions.xml went ahead of the profile, which found its special action in it");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        // A dropped file still on its way would open its dialog after the
        // clean-up, so the clean-up waits for each one's post and call.
        try {
            await B.waitFor(function () {
                var taken = posts.filter(function (r) { return r.status === 200; }).length;
                return posts.length >= sent && posts.every(function (r) { return r.status !== 0; })
                    && (!asked || invoked("ImportDroppedFiles").length >= taken);
            }, 15000, "the dropped files' posts");
            await B.sleep(500);
        } catch (e) { }
        window.fetch = plainFetch;
        if (asked) asked.stop();
        if (heard) heard.stop();
        try {
            for (var n = 0; n < 4 && importFrame(); n++) {
                var frame = importFrame();
                B.click(footButton("Cancel"), "Cancel at clean-up");
                await B.waitFor(function () { return importFrame() !== frame; }, 8000, "the dialog to close at clean-up");
                await B.sleep(500);
            }
            var left = named(NAME1).length + named(NAME2).length;
            if (named(NAME1).length) await remove(NAME1);
            if (named(NAME2).length) await remove(NAME2);
            if (left) {
                var after = await boxState();
                if (base >= 0 && after.items.length !== base) throw new Error("a fresh connection reads " + after.items.length + " profiles, not " + base);
                out.notes.push("the test profile was deleted, and a fresh connection reads " + after.items.length + " profiles");
            }
        } catch (e) {
            out.ok = false;
            out.records = [];
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
