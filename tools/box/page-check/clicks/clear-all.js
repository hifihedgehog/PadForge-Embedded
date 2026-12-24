// Checks Clear All in the pad's two More menus on a box: the header's
// (Views/PadPage.xaml 2579) and the Mappings list's (3227). Each runs
// ClearAllMappings_Click (PadPage.xaml.cs 4402-4423 at bb59658c8), which asks
// PadForge's confirm (ConfirmDialog.Show, Views/ConfirmDialog.xaml and
// .xaml.cs). The page asks that question itself and draws the confirm
// (pages/profiles.js askConfirm): Clear Mappings as the question, what goes
// as the line under it, no detail and no X, 560 wide, then Cancel and Clear
// All in the danger look, with Cancel holding the keyboard and the page
// under it turned off. The box holds no confirm for it. Escape, Enter while
// no button holds the keyboard, and Cancel leave the rows as they were and
// send nothing. Clear All sends one ClearAllMappings_Click, whose
// ClearMappingsCommand clears every row, its Invert with the rest
// (PadViewModel.cs 8750-8785).
//
// The run makes slot 1 as Add a Controller's Xbox tile does when the box
// lists no slot (MainWindow.xaml.cs 6264-6281), and deletes it at the end,
// whatever happened before. It turns Invert on for the first grid row
// before each Clear All, so each clear has something to take off. It runs
// on no slot it did not make, since Clear All clears every row.
//
// The keyboard goes where WPF puts it. A press on More gives More the
// keyboard (ButtonBase.cs 412-422), after the window clears it
// (MainWindow.xaml.cs 182-208). The menu keeps what held the keyboard as
// it opened and gives it back as it closes (ContextMenu.cs 592-622), so
// More holds it when the confirm opens, and again once the confirm has
// gone. A scripted press moves no focus in a browser, so the run gives More
// the focus as the browser does at a press.
//
// The notes name no slot or device: they give counts and PadForge's own
// words. window.__boxClick holds the run's settings: limitMs, its time
// limit.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var PAGE = "Views/PadPage.xaml";
    var out = B.result(PAGE);
    // PadForge's words (Strings.resx): Pad_ClearMappings 2088,
    // Pad_ClearMappingsConfirm 2089, Pad_ClearAll 2401, Common_Cancel 63 and
    // Pad_View_List 396.
    var TITLE = "Clear Mappings";
    var LINE = "Every mapping on this layer will be cleared. Source assignments, extra sources, and combine settings reset to defaults.";
    var ACTION = "Clear All", CANCEL = "Cancel", LIST = "List";
    var pad = null, made = false, row = null, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function rowNow() { return M.byId(row); }
    function q(sel) { return document.querySelector(sel); }
    function where() {
        var a = document.activeElement;
        return !a || a === document.body ? "no control" : (a.className || a.tagName);
    }
    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }
    function record(line, check) { out.records.push({ file: PAGE, line: line, check: check }); }

    // Invert on for the first grid row, as a set of its IsInverted, read on
    // a fresh connection.
    async function invertOn(what) {
        M.set(rowNow(), "IsInverted", true);
        await B.waitFor(function () { return rowNow().IsInverted === true; }, 5000, "Invert on the first grid row " + what);
        await boxReads(what, function (f) {
            if (!f.obj(row) || f.obj(row).IsInverted !== true) return "reads the first grid row's Invert off";
        });
    }

    // A press on More as the browser takes it: More takes the keyboard and
    // the click opens its menu. Then a click on Clear All, which stands
    // enabled in the danger ink, closes the menu and asks.
    async function clearAllFrom(more, what) {
        if (q(".cf-dialog")) throw new Error("a confirm is open before " + what);
        B.reachable(more, what);
        more.focus();
        if (document.activeElement !== more) throw new Error(what + " did not take the keyboard");
        B.click(more, what);
        var item = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".kit-menu-popup .kit-menu-item"), function (n) {
                return n.textContent === ACTION;
            })[0] || null;
        }, 3000, "Clear All in the menu of " + what);
        if (item.getAttribute("aria-disabled") === "true") throw new Error("Clear All stands disabled in the menu of " + what);
        if (!item.classList.contains("danger")) throw new Error("Clear All is not in the danger ink in the menu of " + what);
        B.click(item, "Clear All in the menu of " + what);
        await B.waitFor(function () { return !q(".kit-menu-popup"); }, 2000, "the menu of " + what + " to close");
    }

    // The confirm on the page with PadForge's words and look, Cancel holding
    // the keyboard, the page under it turned off and the confirm's layer
    // the page's last part. The box holds no confirm for the page's own
    // question.
    async function confirmShown(what) {
        var d = await B.waitFor(function () { var x = q(".cf-dialog"); return shown(x) && x; }, 3000, "the confirm after " + what);
        var foot = Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot > button"));
        var cancel = foot[0], act = foot[1];
        if (d.querySelector(".pr-dlg-title").textContent !== TITLE) throw new Error("the confirm's title is not " + TITLE + " after " + what);
        var sub = d.querySelector(".pr-dlg-subtitle");
        if (sub.textContent !== LINE || !shown(sub)) throw new Error("the line under the confirm's title is not Pad_ClearMappingsConfirm after " + what);
        if (shown(d.querySelector(".cf-detail"))) throw new Error("the confirm shows a detail after " + what);
        if (d.querySelector(".pr-dlg-close")) throw new Error("the confirm has an X after " + what);
        if (foot.length !== 2 || cancel.textContent !== CANCEL || act.textContent !== ACTION || !act.classList.contains("ember-destructive"))
            throw new Error("the confirm's foot is not Cancel then Clear All in the danger look after " + what);
        if (document.activeElement !== cancel) throw new Error("Cancel does not hold the keyboard after " + what + ": " + where());
        var layer = d.closest(".pr-dialog-layer");
        var w = d.getBoundingClientRect().width, room = layer.getBoundingClientRect().width;
        if (Math.abs(w - Math.min(560, room)) > 0.5) throw new Error("the confirm is " + w + " wide after " + what);
        var live = Array.prototype.filter.call(document.body.children, function (n) {
            // The spoken line stays on: it is what a screen reader hears under a dialog (pages/profiles.js, mountWindow).
            return n !== layer && n.tagName !== "SCRIPT" && n.id !== "live-said" && !n.hasAttribute("inert");
        });
        if (live.length || document.body.lastElementChild !== layer) throw new Error("the page under the confirm is not turned off after " + what);
        if (now().ConfirmDialog) throw new Error("the box holds a confirm open for the page's own question after " + what);
        return { el: d, cancel: cancel, act: act };
    }

    // The confirm gone, nothing left turned off, and the keyboard back on
    // More.
    async function confirmGone(more, what) {
        await B.waitFor(function () { return !q(".cf-dialog"); }, 3000, "the confirm to go after " + what);
        if (document.querySelector("body > [inert]")) throw new Error("part of the page stays turned off after " + what);
        if (!more.isConnected || document.activeElement !== more) throw new Error("the keyboard is not back on More after " + what + ": it is on " + where());
    }

    // An answer that leaves the rows as they were: no ClearAllMappings_Click,
    // and the first grid row's Invert still on, read on a fresh connection.
    // The page acts on the answer once the confirm's promise settles, after
    // the click, so each run listens until the confirm has gone and a
    // moment more, the same window in which Clear All's call is heard.
    async function answerKeeps(more, answer, what) {
        var c = await confirmShown(what);
        var heard = B.asks(["ClearAllMappings_Click"]);
        try {
            await answer(c);
            await confirmGone(more, what);
            await B.sleep(100);
        } finally { var got = heard.stop(); }
        if (got.length) throw new Error(what + " sent " + got.length + " ClearAllMappings_Click calls");
        await B.sleep(500);
        if (rowNow().IsInverted !== true) throw new Error("the page's model reads the first grid row's Invert off after " + what);
        await boxReads("after " + what, function (f) {
            if (f.obj(row).IsInverted !== true) return "reads the first grid row's Invert off";
            if (f.get(pad.$id, "ConfirmDialog")) return "reads a confirm open";
        });
    }

    // Clear All in the danger look: one ClearAllMappings_Click on the slot,
    // and the first grid row's Invert off, read on a fresh connection.
    async function answerClears(more, what) {
        var c = await confirmShown(what);
        var heard = B.asks(["ClearAllMappings_Click"]);
        try {
            B.click(c.act, "the confirm's Clear All");
            await confirmGone(more, what);
            await B.sleep(100);
        } finally { var got = heard.stop(); }
        if (got.length !== 1 || got[0].id !== pad.$id) throw new Error(what + " sent " + got.length + " ClearAllMappings_Click calls, not one on the slot");
        await B.waitFor(function () { return rowNow().IsInverted === false; }, 8000, "the first grid row's Invert off on the page's model after " + what);
        await boxReads("after " + what, function (f) { if (f.obj(row).IsInverted !== false) return "reads the first grid row's Invert on"; });
        await B.sleep(1500);
        if (document.activeElement !== more) throw new Error("the keyboard is not on More once the box has answered " + what + ": it is on " + where());
    }

    // The four answers through one More: Escape, Enter while no button
    // holds the keyboard, which goes to the default button, Cancel
    // (ConfirmDialog.xaml 19-21), a click on Cancel, then Clear All. A
    // scripted Enter on a button runs no click, so Enter on Cancel itself
    // is the browser's and is not run here.
    async function fourAnswers(more, what) {
        await invertOn("before Clear All in " + what);
        await clearAllFrom(more, what);
        await answerKeeps(more, async function (c) {
            if (!await B.press(c.cancel, "Escape", "the confirm's Cancel")) throw new Error("Escape in the confirm was left to the browser");
        }, "Escape in the confirm from " + what);
        await clearAllFrom(more, what);
        await answerKeeps(more, async function (c) {
            c.el.focus({ preventScroll: true });
            if (!await B.press(c.el, "Enter", "the confirm with no button holding the keyboard")) throw new Error("Enter in the confirm was left to the browser");
        }, "Enter in the confirm from " + what);
        await clearAllFrom(more, what);
        await answerKeeps(more, async function (c) { B.click(c.cancel, "the confirm's Cancel"); }, "Cancel in the confirm from " + what);
        await clearAllFrom(more, what);
        await answerClears(more, "Clear All in the confirm from " + what);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline((window.__boxClick || {}).limitMs || 300000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (padOf(root) || list(root.Pads).length) throw new Error("the box lists a slot: the run clears every row, so it runs only on a slot it makes");
        B.step("slot 1");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
        made = true;
        location.hash = "#/pad/1";
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[0];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Buttons section");
        var first = await B.waitFor(function () { return deref(list(now().Mappings)[0]); }, 8000, "the slot's first grid row");
        row = first.$id;
        if (typeof first.IsInverted !== "boolean") throw new Error("the box sends the first grid row with no IsInverted");
        await boxReads("with the slot made", function (f) {
            if (!f.obj(row) || f.obj(row).IsInverted !== false) return "reads the first grid row's Invert other than off";
        });
        out.notes.push("the run made the slot, with " + list(now().Mappings).length + " grid rows");

        // The header's More (2550-2587).
        B.step("the header's Clear All");
        var headMore = await B.waitFor(function () { var b = q(".pad-more"); return shown(b) && b; }, 8000, "the header's More");
        await fourAnswers(headMore, "the header's More");
        record(2579, "Clear All in the header's More asks PadForge's confirm: " + TITLE + " as its title, Pad_ClearMappingsConfirm under it, no detail and no X, 560 wide, " +
            "Cancel then Clear All in the danger look with Cancel holding the keyboard and the page under it turned off, and no confirm on the box. " +
            "Escape, Enter while no button holds the keyboard, and Cancel send nothing and leave the first grid row's Invert on, read on a fresh connection. Clear All sends one ClearAllMappings_Click on the slot, " +
            "which takes the row's Invert off, read on a fresh connection. After each answer the keyboard is back on More");

        // The list's More (3209-3232), which shows with the list (3213).
        B.step("the list's Clear All");
        var listView = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) { return b.textContent === LIST; })[0];
        }, 10000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");
        var listMore = await B.waitFor(function () { var b = q(".pm-more"); return b && !b.hidden && shown(b) && b; }, 10000, "the Mappings card's More in the List view");
        await fourAnswers(listMore, "the Mappings card's More");
        record(3227, "Clear All in the Mappings list's More asks PadForge's confirm: " + TITLE + " as its title, Pad_ClearMappingsConfirm under it, no detail and no X, 560 wide, " +
            "Cancel then Clear All in the danger look with Cancel holding the keyboard and the page under it turned off, and no confirm on the box. " +
            "Escape, Enter while no button holds the keyboard, and Cancel send nothing and leave the first grid row's Invert on, read on a fresh connection. Clear All sends one ClearAllMappings_Click on the slot, " +
            "which takes the row's Invert off, read on a fresh connection. After each answer the keyboard is back on More");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (q(".kit-menu-popup")) await B.press(q(".kit-menu-popup .kit-menu"), "Escape", "the open menu");
            var open = q(".cf-dialog");
            if (open) {
                var c0 = open.querySelector(".pr-dlg-foot > button");
                if (c0) B.click(c0, "the open confirm's Cancel");
                await B.waitFor(function () { return !q(".cf-dialog"); }, 3000, "the open confirm to go");
            }
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f9 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + list((f9.obj(M.root().$id) || {}).Pads).length + " pads");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
