// Drives Controller Presets... on the Extended card (pages/pad-mappings.js,
// PadPage.xaml 4438-4441) and the dialog it opens (pages/pad-presets.js,
// ManageProfilesDialog.xaml and .xaml.cs) on the one Extended slot that
// extended-present.js made, or, where the box lists no controller, on one
// the first run makes with no device, and checks them against PadForge's
// lines. Run it twice on a board, with the box restarted between, and
// --set's preset a HIDMaestro preset's JSON whose id the box's settings
// hold no preset of:
//   --set '{"preset": json}' opens the dialog and closes it with Escape,
//   which changes nothing (336-337). It opens it again, imports the preset
//   from a file the page hands the box (187-232), exports it (143-166),
//   and closes the dialog, which picks the preset on the slot
//   (PadPage.xaml.cs 5821-5832 at bb59658c8). Then it waits for the box to save.
//   --set '{"phase":"saved","id":id,"name":name}' checks that the slot and
//   the list kept the preset across the restart, then deletes it (171-185):
//   the first confirm is canceled and the second taken. While the confirm
//   is up the box refuses a call on the dialog. After the delete the slot
//   goes back to the Custom entry (SettingsService.cs 6777-6800).
// It hands back booleans, numbers, the test preset's id and the status
// lines, and leaves the settings changed, so restore the board's settings
// after it. A phase whose checks all pass gives a record for each control
// it proved: the first for the card's button, Import from File and Export,
// the second for the list, Delete and Close.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ManageProfilesDialog.xaml");
    var failed = 0;
    function check(name, ok, got) {
        out.notes.push((ok ? "ok " : "FAIL ") + name + (got === undefined ? "" : ": " + JSON.stringify(got)));
        if (!ok) failed++;
    }
    function rec(line, words, file) { out.records.push(file ? { file: file, line: line, check: words } : { line: line, check: words }); }
    function list(v) { return Array.isArray(v) ? v : []; }
    var phase = args.phase || "import";
    var ELLIPSIS = String.fromCharCode(0x2026), LQ = String.fromCharCode(0x201C), RQ = String.fromCharCode(0x201D);
    var FILE = "padforge-preset.json", CUSTOM = "padforge-custom";
    var caught = [], picks = [], anchorClick = HTMLAnchorElement.prototype.click, inputClick = HTMLInputElement.prototype.click;
    var pi = -1;
    function pad() { return S.padOf(pi); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dialogObj() { var s = settings(); return s && s.ManageProfilesDialog || null; }
    function win() { var f = document.querySelector(".mp-dialog"); return f && f.isConnected ? f : null; }
    function rowsShown() { var f = win(); return f ? Array.prototype.slice.call(f.querySelectorAll(".mp-row")) : []; }
    function rowFor(id) {
        return rowsShown().filter(function (r) { var x = r.querySelector(".mp-id"); return x && x.textContent === id; })[0] || null;
    }
    function status() { var f = win(), n = f && f.querySelector(".mp-status"); return n ? n.textContent : null; }
    function importBtn() { var f = win(); return f && f.querySelector(".ui-button.mp-button"); }
    function closeBtn() { var f = win(); return f && f.querySelector(".pr-dlg-foot .pr-dlg-button"); }
    function confirmWin() { var f = document.querySelector(".cf-dialog"); return f && f.isConnected ? f : null; }
    function closed() { return !dialogObj() && !win(); }
    async function openDialog(what) {
        var btn = document.querySelector(".pm-ext-card .pm-ext-import");
        B.reachable(btn, "Controller Presets" + ELLIPSIS);
        B.click(btn, "Controller Presets" + ELLIPSIS);
        return B.waitFor(function () { return dialogObj() && win(); }, 10000, what);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (phase === "import" && S.navItems().length === 0) {
            M.invoke(M.root(), "CreateController", { Type: "Extended", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made an Extended controller with no device");
        }
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        pi = S.navItems()[0].PadIndex;
        await B.waitFor(function () { var p = pad(); return p && p.OutputType === "Extended" && p.ExtendedConfigBar && p; }, 15000, "the Extended slot's card");
        location.hash = "#/pad/" + (pi + 1);
        var btn = await B.waitFor(function () {
            var c = document.querySelector(".pm-ext-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c.querySelector(".pm-ext-import");
        }, 15000, "the Extended card's Controller Presets" + ELLIPSIS);

        if (phase === "import") {
            if (typeof args.preset !== "string") throw new Error("--set gave no preset");
            var want = JSON.parse(args.preset), id = want.id + "-user";
            B.step("the card's button");
            var clone = document.querySelector(".pm-ext-card .pm-ext-clone");
            check("Controller Presets" + ELLIPSIS + " reads PadForge's words and tooltip (Strings.resx 2243 and 2245)",
                btn.textContent === "Controller Presets" + ELLIPSIS && btn.title.indexOf("Manage the controller presets you added") === 0);
            check("it stands 8 before Clone Device 1:1 (4438-4442)", !!clone && btn.nextElementSibling === clone
                && Math.round(clone.getBoundingClientRect().left - btn.getBoundingClientRect().right) === 8);
            check("the slot's preset is not the test preset", pad().ProfileId !== id);
            var before = pad().ProfileId;

            B.step("open, then Escape");
            var f = await openDialog("the dialog");
            var count0 = list(dialogObj().ImportedListItems).length;
            out.notes.push("presets the box held before: " + count0);
            check("the title and the line under it are PadForge's (8-9)",
                f.querySelector(".pr-dlg-title").textContent === "Controller Presets"
                && f.querySelector(".pr-dlg-subtitle").textContent === "Add a preset for a controller PadForge does not ship, from a file or from the controller itself.");
            check("the window has no X (DialogWindow.cs 31-32)", !f.querySelector(".pr-dlg-close"));
            var foot = f.querySelectorAll(".pr-dlg-foot button");
            check("the foot holds Close alone (38-44)", foot.length === 1 && foot[0].textContent === "Close");
            check("Import from File" + ELLIPSIS + " holds the focus, as Loaded gives it (96)", document.activeElement === importBtn()
                && importBtn().textContent === "Import from File" + ELLIPSIS);
            var heads = Array.prototype.map.call(f.querySelectorAll(".pr-dlg-head3"), function (x) { return x.textContent; });
            var picker = f.querySelector(".ui-combo.mp-device"), go = f.querySelector(".mp-device-import");
            check("the part for a connected controller is drawn: its heading, its picker and Import (109-120)",
                heads.indexOf("Import from a Connected Device") >= 0 && !!picker && picker.getAttribute("aria-label") === "Import from a Connected Device"
                && !!go && go.textContent === "Import" && Math.round(go.getBoundingClientRect().left - picker.getBoundingClientRect().right) === 10, heads);
            check("the heading and list show while the box holds a preset (139)", (count0 > 0) === !f.querySelector(".mp-block").hidden);
            check("the page under the dialog takes no press", !!document.querySelector(".pm-ext-card").closest("[inert]"));
            await B.press(importBtn(), "Escape", "Import from File" + ELLIPSIS);
            await B.waitFor(closed, 8000, "the dialog to close on Escape");
            await B.sleep(500);
            check("Escape closes it, and the slot keeps its preset (336-337)", pad().ProfileId === before);
            check("the page under it takes presses again", !document.querySelector(".pm-ext-card").closest("[inert]"));

            B.step("import from a file");
            f = await openDialog("the dialog again");
            var seen = { disabled: false, checking: false };
            var watch = new MutationObserver(function () {
                if (importBtn() && importBtn().disabled) seen.disabled = true;
                if (status() === "Checking the preset" + ELLIPSIS) seen.checking = true;
            });
            watch.observe(f, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["disabled"] });
            HTMLInputElement.prototype.click = function () {
                if (this.type !== "file") return inputClick.call(this);
                picks.push(this.accept);
                Object.defineProperty(this, "files", { value: [new File([args.preset], FILE, { type: "application/json" })] });
                this.dispatchEvent(new Event("change"));
            };
            B.click(importBtn(), "Import from File" + ELLIPSIS);
            await B.waitFor(function () { return /^(Imported from|Nothing was imported|Read failed)/.test(status() || "") && importBtn() && !importBtn().disabled; }, 40000, "the import's end");
            watch.disconnect();
            out.notes.push("status after the import: " + status());
            check("the picker offered the preset's kind first (190-196)", picks.length === 1 && picks[0] === ".json", picks);
            check("the import ran busy: Import from File was off and the line said it was checking (113-127)", seen.disabled && seen.checking, seen);
            check("the line reads the import's words (226-228)", status() === "Imported from " + FILE + ".");
            var row = rowFor(id);
            check("the list holds the preset under its id with -user (SettingsService.cs 6875-6915)", !!row && rowsShown().length === count0 + 1);
            if (row) {
                check("the row shows its name, and no problem line", row.querySelector(".mp-name").textContent === want.name
                    && row.querySelector(".mp-problem").hidden && row.getAttribute("aria-label") === want.name);
                check("the row holds Export" + ELLIPSIS + " and Delete (87-95)", row.querySelectorAll("button").length === 2
                    && row.querySelector(".mp-small:not(.danger)").textContent === "Export" + ELLIPSIS
                    && row.querySelector(".mp-small.danger").textContent === "Delete");
            }
            check("the focus went back to Import from File" + ELLIPSIS + " (126)", document.activeElement === importBtn());

            B.step("export");
            HTMLAnchorElement.prototype.click = function () {
                caught.push({ href: this.getAttribute("href"), name: this.download, inPage: document.body.contains(this), hidden: this.hidden });
            };
            if (!row) throw new Error("the preset's row is missing");
            B.click(row.querySelector(".mp-small:not(.danger)"), "the row's Export" + ELLIPSIS);
            var link = await B.waitFor(function () { return caught[0] || null; }, 15000, "the box's file");
            check("the page saves the box's file through one hidden link to /transfer/, named for the preset (147-152)",
                caught.length === 1 && link.inPage && link.hidden && /^\/transfer\/[0-9a-f]{32}$/.test(link.href) && link.name === id + ".json", link.name);
            var res = await fetch(link.href, { cache: "no-store" });
            var got = null;
            try { got = res.status === 200 ? JSON.parse(await res.text()) : null; } catch (e) { got = null; }
            check("the file is the preset's JSON, with its id and name (SettingsService.cs 6807-6830)", !!got && got.id === id && got.name === want.name);
            await B.waitFor(function () { return status() === "Exported to " + id + ".json"; }, 5000, "the export's status line");
            check("the line names the file as the page saves it (158-159)", status() === "Exported to " + id + ".json");

            B.step("close");
            B.click(closeBtn(), "Close");
            await B.waitFor(closed, 8000, "the dialog to close");
            await B.waitFor(function () { return pad().ProfileId === id; }, 8000, "the slot to take the preset");
            check("Close picks the imported preset on the slot (336-337, PadPage.xaml.cs 5821-5832)", pad().ProfileId === id);
            check("the slot's preset choices hold it", list(pad().PresetChoices).some(function (c) { return c && c.Id === id; }));
            out.notes.push("id " + id);
            var stored = await B.fresh();
            check("a fresh connection reads the preset on the slot", stored.get(pad().$id, "ProfileId") === id);
            await B.sleep(6000);
            rec(4438, "Controller Presets" + ELLIPSIS + " on the Extended card opens PadForge's dialog, Escape closes it with the slot's preset kept, and Close after an import puts "
                + "the imported preset on the slot, read on a fresh connection", "Views/PadPage.xaml");
            rec(104, "Import from File" + ELLIPSIS + " takes a preset's file the page hands the box: the button is off and the line says it is checking while it runs, then the line reads "
                + "Imported from the file, the list holds the preset under its id with -user, and the focus is back on the button");
            rec(87, "a row's Export" + ELLIPSIS + " saves the preset through one link to the box's file, named for its id, whose JSON holds the preset's id and name, and the line names the file");
        } else if (phase === "saved") {
            var sid = args.id, name = args.name;
            B.step("after the restart");
            check("the slot kept the preset across the restart", pad().ProfileId === sid);
            var g = await openDialog("the dialog");
            var r = await B.waitFor(function () { return rowFor(sid); }, 8000, "the preset's row");
            var n0 = rowsShown().length, d0 = dialogObj();
            check("the list kept the preset", !!r);

            B.step("Delete, then Cancel");
            B.click(r.querySelector(".mp-small.danger"), "the row's Delete");
            var cf = await B.waitFor(confirmWin, 8000, "the confirm");
            check("the confirm asks with PadForge's words (175-178, Strings.resx 2261-2262)",
                cf.querySelector(".pr-dlg-title").textContent === "Delete Preset?"
                && cf.querySelector(".pr-dlg-subtitle").textContent === "Any controller that uses " + name + " goes back to the Custom entry. This cannot be undone.");
            check("its action is Delete in the danger look", !!cf.querySelector(".ember-destructive") && cf.querySelector(".ember-destructive").textContent === "Delete");
            check("the dialog under the confirm takes no press", g.closest(".pr-dialog-layer").hasAttribute("inert"));
            M.invoke(d0, "CloseButton_Click");
            await B.sleep(1500);
            check("while the confirm is up the box refuses a call on the dialog", dialogObj() === d0 && !!confirmWin());
            B.click(cf.querySelector(".pr-dlg-foot .pr-dlg-button:not(.ember-destructive)"), "the confirm's Cancel");
            await B.waitFor(function () { return !confirmWin(); }, 8000, "the confirm to close");
            await B.sleep(800);
            check("Cancel leaves the preset and the slot", !!rowFor(sid) && pad().ProfileId === sid && dialogObj() === d0);
            check("the dialog takes presses again", !g.closest(".pr-dialog-layer").hasAttribute("inert"));

            B.step("Delete, then Delete");
            B.click(rowFor(sid).querySelector(".mp-small.danger"), "the row's Delete");
            cf = await B.waitFor(confirmWin, 8000, "the confirm again");
            B.click(cf.querySelector(".ember-destructive"), "the confirm's Delete");
            await B.waitFor(function () { return !confirmWin() && !rowFor(sid); }, 10000, "the row to go");
            await B.waitFor(function () { return status() === "Deleted " + LQ + name + "." + RQ; }, 5000, "the delete's status line");
            check("the line reads the delete's words (182-183)", status() === "Deleted " + LQ + name + "." + RQ);
            check("the list lost the row", rowsShown().length === n0 - 1);
            check("the heading and list follow the presets left (139)", (n0 - 1 > 0) === !g.querySelector(".mp-block").hidden);
            await B.waitFor(function () { return document.activeElement === importBtn(); }, 3000, "the focus on Import from File" + ELLIPSIS);
            check("the focus went to Import from File" + ELLIPSIS + " (184)", document.activeElement === importBtn());
            await B.waitFor(function () { return pad().ProfileId === CUSTOM; }, 8000, "the slot's Custom entry");
            check("the slot went back to the Custom entry (SettingsService.cs 6785-6794)", pad().ProfileId === CUSTOM);

            B.step("close");
            B.click(closeBtn(), "Close");
            await B.waitFor(closed, 8000, "the dialog to close");
            await B.sleep(800);
            check("Close with no import leaves the slot on the Custom entry (336-337)", pad().ProfileId === CUSTOM);
            var left = await B.fresh();
            check("a fresh connection reads the Custom entry on the slot", left.get(pad().$id, "ProfileId") === CUSTOM);
            await B.sleep(6000);
            rec(53, "the list and the slot kept the imported preset across the box's restart");
            rec(92, "a row's Delete asks PadForge's confirm (Strings.resx 2261-2262): Cancel leaves the preset and the slot, and Delete takes the row, reads Deleted with the name, gives "
                + "Import from File" + ELLIPSIS + " the focus and puts the slot on the Custom entry, read on a fresh connection. While the confirm is up the box refuses a call on the dialog");
            rec(40, "Close with nothing imported closes the dialog and leaves the slot's preset");
        } else {
            throw new Error("no phase named " + phase);
        }
        out.notes.push(failed ? failed + " of the checks failed" : "every check passed");
        out.ok = failed === 0;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        HTMLAnchorElement.prototype.click = anchorClick;
        HTMLInputElement.prototype.click = inputClick;
        var p = pi >= 0 ? pad() : null;
        if (p && p.ConfirmDialog) M.invoke(p.ConfirmDialog, "Cancel");
        if (dialogObj()) setTimeout(function () { if (dialogObj()) M.invoke(dialogObj(), "CloseButton_Click"); }, 300);
    }
    if (!out.ok) out.records = [];
    return out;
})();
