// Checks Update Now on the Settings page's Controller Database row
// (SettingsPage.xaml 648-697 at bb59658c8) through the page on a box, with
// the community's Linux rows. --set gives the address of a copy of
// SDL_GameControllerDB's gamecontrollerdb.txt that the test serves, an
// https address on the default port whose certificate the box trusts, and
// the numbers the box must say:
//   {"address": "https://localhost/gamecontrollerdb.txt", "builtIn": 487, "rows": 118}
// - With nothing downloaded the report reads the built-in mappings and the
//   day of the community copy they come from.
// - Change takes the address, and Update Now, pressed with the mouse, sends
//   one UpdateControllerDatabaseCommand. The line under the row reads In
//   use at once, and the report gains the day, the address's host and the
//   number of new rows (ControllerDatabaseController.cs UpdateAsync and
//   Store, ControllerDatabaseStatus.cs Facts).
// - Update Now pressed again sends the tag the address gave. The line reads
//   that the file has not changed, and the report stays.
// - The row's reset takes the downloaded rows away, puts the community's
//   address back and empties the line under the row (Reset).
// {"address": "community"} asks the community's own file in place of a copy
// the test serves, from a box that reaches it. The report then holds the
// new rows and the changed ones, given in "rows" and "changed" where they
// are known.
// The notes give numbers, booleans and PadForge's words. The run changes
// the settings, so restore the box's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var PAGE = "Views/SettingsPage.xaml";
    var out = B.result(PAGE);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        ok: "OK", // 67
        updates: "Updates", // 1176
        updateNow: "Update Now", // 1189
        updating: "Updating\u2026", // 1190
        downloadFrom: "Download From", // 7042
        change: "Change\u2026", // 7044
        community: "Use the Community\u2019s File", // 7045
        inUse: "In use at once.", // 7041
        same: "The community database has not changed since the last update.", // 1220
        sameAt: "The file at {0} has not changed since the last update." // 1221
    };
    var DAY = "([0-9]{4}-[0-9]{2}-[0-9]{2})";
    // ControllerDatabase_BuiltIn_Format, _BuiltInUpdated_Format and
    // _BuiltInUpdatedFrom_Format with its form for one row (1216-1219).
    var BUILT_IN = new RegExp("^Built in: ([0-9]+) mappings, community copy of " + DAY + "[.]$");
    var UPDATED = new RegExp("^Built in: ([0-9]+) mappings, community copy of " + DAY + "[.] Downloaded " + DAY
        + ": ([0-9]+) new rows, ([0-9]+) changed[.]$");
    var UPDATED_FROM = new RegExp("^Built in: ([0-9]+) mappings, community copy of " + DAY + "[.] Downloaded " + DAY
        + " from (.+): ([0-9]+) new rows?[.]$");

    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return q('.st-card[data-card="' + W.updates + '"]'); }
    function item() { var c = card(); return c && qa(".st-item", c).filter(function (i) { return i.getAttribute("data-terms"); })[0]; }
    function row() { return q(".setting-row", item()); }
    function status() { return q(".st-row-status", row()); }
    function line() { return q(".st-db-result", item()); }
    function more() { return q(".more-row.st-more", item()); }
    function grid() { return qa(".st-db-grid", more()).filter(function (g) { return q(".st-db-label", g).textContent === W.downloadFrom; })[0]; }
    function button(root, words) { return root ? qa("button", root).filter(function (b) { return b.textContent === words; })[0] || null : null; }
    function dialog() { return q(".df-dialog"); }
    function record(at, check) { out.records.push({ file: PAGE, line: at, check: check }); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The calls the page sends while act runs, in order.
    async function heard(act) {
        var ownInvoke = M.invoke, got = [];
        M.invoke = function (obj, command) { got.push({ id: obj && obj.$id, command: command }); return ownInvoke.apply(this, arguments); };
        try { await act(); } finally { M.invoke = ownInvoke; }
        return got;
    }
    async function freshReads(prop, want, what) {
        var got = (await B.fresh()).get(vm().$id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + plain(JSON.stringify(got)).slice(0, 120) + " " + what);
    }

    // Update Now pressed with the mouse, to the end of the download: one
    // call goes out, the button takes no press while the box updates, and
    // the line under the row and the report are the box's words. A line
    // the box gives as a warning is the run's failure, told in its words.
    async function update(want, what) {
        var b = button(row(), W.updateNow), busy = false, last = vm().ControllerDatabaseResult;
        if (!b || b.disabled) throw new Error("Update Now takes no press " + what);
        var watch = new MutationObserver(function () { if (b.textContent === W.updating && b.disabled) busy = true; });
        watch.observe(b, { childList: true, characterData: true, subtree: true, attributes: true });
        var got;
        try {
            got = await heard(async function () {
                await realClick(b, "Update Now");
                // The line of the update before stands until the box's
                // first answer to this one reaches the page.
                await B.waitFor(function () {
                    var now = vm().ControllerDatabaseResult;
                    return vm().IsControllerDatabaseUpdating !== true && now && now !== last;
                }, 60000,
                    "the end of the update " + what);
            });
        } finally { watch.disconnect(); }
        if (got.length !== 1 || got[0].command !== "UpdateControllerDatabaseCommand" || got[0].id !== vm().$id)
            throw new Error("Update Now sent " + got.length + " calls " + what + ", not one UpdateControllerDatabaseCommand");
        var said = vm().ControllerDatabaseResult;
        if (vm().ControllerDatabaseResultIsWarning === true || said !== want) throw new Error("the update " + what + " came to: " + plain(said));
        await B.waitFor(function () {
            return b.textContent === W.updateNow && !b.disabled && shows(line()) && line().textContent === want
                && !line().classList.contains("st-wait") && status().textContent === vm().ControllerDatabaseStatus;
        }, 5000, "the page's row to show the update " + what);
        await freshReads("ControllerDatabaseResult", want, what);
        await freshReads("ControllerDatabaseStatus", status().textContent, what);
        return busy;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        if (!args.address) throw new Error("--set gives no address to download from");
        var own = args.address !== "community";
        await B.waitFor(function () { return vm() && card() && item(); }, 20000, "the box's Settings and the Updates card");
        if (String(vm().SelectedSettingsGroup || "General") !== "General") {
            B.click(qa(".st-group-list .st-group-button")[0], "General");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "General" && shows(card()); }, 5000, "the General group");
        }

        B.step("the report with nothing downloaded");
        var before = await B.waitFor(function () { return shows(status()) && status().textContent; }, 10000, "the report");
        var told = BUILT_IN.exec(before);
        if (!told) throw new Error("the report reads " + plain(before));
        if (args.builtIn !== undefined && Number(told[1]) !== args.builtIn) throw new Error("the box says " + told[1] + " built-in mappings, not " + args.builtIn);
        if (vm().ControllerDatabaseResult || shows(line())) throw new Error("a line stands under the row before an update");
        if (vm().HasOwnControllerDatabaseAddress === true) throw new Error("Download From names an address of the user's as the run starts");
        var community = vm().ControllerDatabaseAddress;
        out.notes.push("the report reads " + plain(before));

        if (!more().classList.contains("expanded")) {
            B.click(q(".fold-head", more()), "the row's More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 2000, "More to open");
        }
        if (own) {
            B.step("the address");
            await realClick(button(grid(), W.change), "Change");
            var ok = await B.waitFor(function () { return shows(dialog()) && button(q(".pr-dlg-foot", dialog()), W.ok); }, 8000, "the Download From dialog");
            // The box opens with Download From's address, which a person
            // replaces: one input that empties it, then a letter at a time.
            var box = q(".df-box", dialog());
            box.focus();
            box.value = "";
            box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
            await B.typeLive(box, args.address, "the address box", 15);
            await realClick(ok, "OK");
            await B.waitFor(function () { return !dialog() && vm().ControllerDatabaseAddress === args.address && vm().HasOwnControllerDatabaseAddress === true; },
                8000, "Download From to take the address");
            await B.waitFor(function () { return q(".st-db-address", grid()).textContent === args.address && shows(button(grid(), W.community)); }, 3000,
                "the address on the page");
        }
        var host = own ? new URL(args.address).hostname : null;

        B.step("Update Now");
        var busy = await update(W.inUse, "with the list new to the box");
        var after = status().textContent, got = (own ? UPDATED_FROM : UPDATED).exec(after);
        if (!got) throw new Error("the report after the download reads " + plain(after));
        if (got[1] !== told[1] || got[2] !== told[2]) throw new Error("the download changed what the box says is built in: " + plain(after));
        if (own && got[4] !== host) throw new Error("the report names " + plain(got[4]) + ", not the address's host");
        var rows = Number(own ? got[5] : got[4]), changed = own ? null : Number(got[5]);
        if (args.rows !== undefined && rows !== args.rows) throw new Error("the box says " + rows + " new rows, not " + args.rows);
        if (!own && args.changed !== undefined && changed !== args.changed) throw new Error("the box says " + changed + " changed, not " + args.changed);
        out.notes.push("Update Now came to " + plain(W.inUse) + " and the report reads " + plain(after) + (busy ? ", the button having read Updating with no press taken"
            : ", with no pass of the page's while the button read Updating"));

        B.step("Update Now again");
        await update(own ? W.sameAt.replace("{0}", host) : W.same, "with nothing changed");
        if (status().textContent !== after) throw new Error("the second update changed the report to " + plain(status().textContent));
        out.notes.push("Update Now again came to " + plain(vm().ControllerDatabaseResult) + " and the report stays");

        B.step("the reset");
        var sent = await heard(async function () {
            await realClick(q(".quiet-reset", row()), "the row's reset");
            await B.waitFor(function () { return vm().ControllerDatabaseStatus === before; }, 8000, "the built-in report back");
        });
        if (sent.length !== 1 || sent[0].command !== "ResetSettingCommand") throw new Error("the row's reset sent " + sent.length + " calls, not one ResetSettingCommand");
        await B.waitFor(function () {
            return status().textContent === before && !shows(line()) && vm().ControllerDatabaseAddress === community
                && vm().HasOwnControllerDatabaseAddress !== true && q(".st-db-address", grid()).textContent === community && !shows(button(grid(), W.community));
        }, 5000, "the row, the line and the address as they were");
        await freshReads("ControllerDatabaseStatus", before, "after the reset");
        await freshReads("ControllerDatabaseAddress", community, "after the reset");
        out.notes.push("the row's reset put the report, the line under the row and the community's address back");

        record(654, "Update Now, pressed with the mouse, sends UpdateControllerDatabaseCommand. The box downloads the list from "
            + (own ? "an address of the test's" : "the community's address") + ", the line under the row reads In use at once and the report gains the day, "
            + (own ? "the host and the new rows" : "the new rows and the changed ones") + ", read on a fresh connection. Pressed again, the line says the file has not changed");
        record(675, "The line under the row shows what the last update came to, and goes with the row's reset, which takes the downloaded "
            + "rows away and puts the community's address back, read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    } finally {
        try {
            if (dialog()) {
                var cancel = q(".pr-dlg-foot button", dialog());
                if (cancel) cancel.click();
                await B.waitFor(function () { return !dialog(); }, 8000, "the Download From dialog's clean-up");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ", " : "") + "clean-up: " + plain(e && e.message || e);
        }
    }
    out.notes = out.notes.map(plain);
    if (!out.ok) out.records = [];
    return out;
})()
