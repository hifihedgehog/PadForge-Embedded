// Checks Copy From (Views/CopyFromDialog.xaml) on a box. The run makes
// slot 2 as Add a Controller's Xbox tile does, so that slot 1's mappings
// are a source for slot 2's Copy From (MainWindow.xaml.cs 8784-8916 at bb59658c8), and
// opens the dialog from slot 2's Mappings More (PadPage.xaml 3209-3232) as
// a person does. The page's dialog is checked against the box's on a fresh
// connection. Cancel closes it with nothing copied. Copy and a double click
// on the picked row each send that row's index, and the box copies and
// closes the dialog (8933-9055, CopyFromDialog.xaml.cs 64-87). Slot 2 is
// deleted at the end, whatever happened before. The notes name no slot or
// device: they give counts and indexes only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/CopyFromDialog.xaml");
    var COPIED = "Settings copied from selected device.";   // Status_SettingsCopiedFromDevice, Strings.resx 270
    var MENU_WORD = "Copy From" + String.fromCharCode(0x2026);   // Pad_CopyFrom, 2398
    var pad1 = null, pad2 = null, made2 = false, asked = null, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : ""; }
    function padAt(root, index) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === index; })[0] || null;
    }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dialog() { var s = settings(), d = s && s.CopyFromDialog; return d && typeof d === "object" ? d : null; }
    function frame() { return document.querySelector(".pr-dialog.pr-copyfrom"); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }

    // Slot 2's Mappings card in its List view, then its More, then the
    // menu's Copy From. The More shows with the list only (PadPage.xaml
    // 3209-3232, pad-mappings.js renderHead), so the run picks List
    // (2983-3006) first, as a person does. A pick of List while the list
    // shows changes nothing on the page (pad-mappings.js goTab).
    async function openFromMenu(what) {
        B.step(what);
        var listView = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) {
                return b.textContent === "List";   // Pad_View_List, Strings.resx 396
            })[0];
        }, 10000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");
        var more = await B.waitFor(function () {
            var b = document.querySelector(".pm-more");
            return b && !b.hidden && b.getBoundingClientRect().width > 0 ? b : null;
        }, 10000, "the Mappings card's More in the List view");
        B.click(more, "the Mappings card's More");
        var item = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".kit-menu-popup .kit-menu-item"), function (b) {
                return b.textContent === MENU_WORD;
            })[0];
        }, 3000, "the menu's Copy From");
        B.click(item, "the menu's Copy From");
        await B.waitFor(function () { return dialog() && frame(); }, 8000, what);
    }

    async function closed(what) {
        await B.waitFor(function () { return !dialog() && !frame(); }, 8000, what);
        var f = await B.fresh();
        var s = f.obj(settings().$id);
        if (s && s.CopyFromDialog) throw new Error("a fresh connection still holds the dialog after " + what);
        return f;
    }

    // The page's dialog against the box's, read on a fresh connection: the
    // title, the line under it, each row's Name and Detail, the picked row,
    // and Cancel and Copy in the foot.
    async function matches(what) {
        var f = await B.fresh(), d = dialog(), box = d && f.obj(d.$id);
        if (!box) throw new Error("a fresh connection has no Copy From dialog " + what);
        var rows = list(deref(f, box.DeviceListItems)).map(function (x) { return deref(f, x) || {}; });
        var fr = frame();
        if (fr.querySelector(".pr-dlg-title").textContent !== "Copy From") throw new Error("the title is not Copy From " + what);
        var sub = fr.querySelector(".pr-dlg-subtitle");
        if (sub.textContent !== text(box.Subtitle) || sub.hidden !== !text(box.Subtitle))
            throw new Error("the line under the title differs from the box's " + what);
        if (fr.querySelector(".pr-dlg-close")) throw new Error("the dialog shows an X " + what);
        var shown = fr.querySelectorAll(".pr-cf-row");
        if (!rows.length) throw new Error("the box's dialog has no rows " + what);
        if (shown.length !== rows.length) throw new Error("the page shows " + shown.length + " rows, the box " + rows.length + " " + what);
        rows.forEach(function (r, i) {
            var n = shown[i], detail = n.querySelector(".pr-cf-detail");
            if (n.querySelector(".pr-cf-name").textContent !== text(r.Name)) throw new Error("row " + (i + 1) + "'s name differs from the box's " + what);
            if (detail.textContent !== text(r.Detail) || detail.hidden !== !text(r.Detail))
                throw new Error("row " + (i + 1) + "'s second line differs from the box's " + what);
            var label = text(r.Detail) ? text(r.Name) + ", " + text(r.Detail) : text(r.Name);
            if (n.getAttribute("aria-label") !== label) throw new Error("row " + (i + 1) + " is not read by its ReadName " + what);
            var picked = i === box.DeviceListSelectedIndex;
            if ((n.getAttribute("aria-selected") === "true") !== picked)
                throw new Error("row " + (i + 1) + (picked ? " is not" : " is") + " picked on the page " + what);
        });
        var foot = Array.prototype.map.call(fr.querySelectorAll(".pr-dlg-foot button"), function (b) { return b.textContent; });
        if (foot.join("|") !== "Cancel|Copy") throw new Error("the foot holds " + foot.length + " buttons not Cancel and Copy " + what);
        return { rows: rows.length, picked: box.DeviceListSelectedIndex };
    }

    function footButton(word) {
        return Array.prototype.filter.call(frame().querySelectorAll(".pr-dlg-foot button"), function (b) { return b.textContent === word; })[0];
    }

    function sent(command) {
        return asked.got.filter(function (g) { return g.command === command; });
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { var r = M.root(); return padAt(r, 0) && r; }, 20000, "the graph with slot 1");
        pad1 = padAt(root, 0);
        if (padAt(root, 1)) throw new Error("slot 2 is already listed");
        if (dialog()) throw new Error("a Copy From dialog is already open");

        B.step("slot 2");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        pad2 = await B.waitFor(function () { return padAt(M.root(), 1); }, 10000, "slot 2 on the graph");
        made2 = true;
        location.hash = "#/pad/2";
        await B.sleep(1500);
        asked = B.asks(["CopyFromCommand", "OkButton_Click", "DeviceList_MouseDoubleClick", "CancelButton_Click"]);

        // Cancel (26-27).
        await openFromMenu("the dialog's first opening");
        var first = await matches("on its first opening");
        out.notes.push("slot 2's Copy From lists " + first.rows + " rows with row " + (first.picked + 1) + " picked");
        var d1 = dialog();
        B.click(footButton("Cancel"), "Cancel");
        var f1 = await closed("Cancel");
        var cancels = sent("CancelButton_Click");
        if (cancels.length !== 1 || cancels[0].id !== d1.$id || cancels[0].arg !== undefined)
            throw new Error("Cancel sent " + cancels.length + " CancelButton_Click calls, not one with no arg on the dialog");
        if (sent("OkButton_Click").length || sent("DeviceList_MouseDoubleClick").length) throw new Error("Cancel sent a copy");
        out.records.push({ line: 26, check: "Cancel invokes CancelButton_Click on Copy From: the box closes the dialog, read on a fresh connection, and no copy goes" });
        out.notes.push("after Cancel the message line reads the copy's words: " + (text((f1.obj(M.root().Main.$id) || {}).StatusText) === COPIED));

        // Copy (28-29).
        await openFromMenu("the dialog's second opening");
        var second = await matches("on its second opening");
        var d2 = dialog();
        B.click(footButton("Copy"), "Copy");
        var f2 = await closed("Copy");
        var oks = sent("OkButton_Click");
        if (oks.length !== 1 || oks[0].id !== d2.$id || !oks[0].arg || oks[0].arg.index !== second.picked)
            throw new Error("Copy sent " + oks.length + " OkButton_Click calls, not one with the picked row's index");
        var status = text((f2.obj(M.root().Main.$id) || {}).StatusText);
        if (status !== COPIED) throw new Error("after Copy the message line does not read Status_SettingsCopiedFromDevice");
        out.records.push({ line: 28, check: "Copy invokes OkButton_Click with the picked row's index: the box copies, sets Status_SettingsCopiedFromDevice and closes the dialog, read on a fresh connection" });

        // A double click on the picked row (36): the second press of a
        // double click, as the browser counts it.
        await openFromMenu("the dialog's third opening");
        var third = await matches("on its third opening");
        var d3 = dialog();
        var row = frame().querySelectorAll(".pr-cf-row")[third.picked];
        B.reachable(row, "the picked row");
        row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1, detail: 1 }));
        row.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, detail: 1 }));
        if (sent("DeviceList_MouseDoubleClick").length) throw new Error("one press sent a double click");
        row.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1, detail: 2 }));
        row.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, detail: 2 }));
        await closed("the double click");
        var doubles = sent("DeviceList_MouseDoubleClick");
        if (doubles.length !== 1 || doubles[0].id !== d3.$id || !doubles[0].arg || doubles[0].arg.index !== third.picked)
            throw new Error("the double click sent " + doubles.length + " DeviceList_MouseDoubleClick calls, not one with the picked row's index");
        out.records.push({ line: 36, check: "A double click on the picked row invokes DeviceList_MouseDoubleClick with its index: the box copies and closes the dialog, read on a fresh connection" });

        if (sent("CopyFromCommand").length !== 3) throw new Error("the menu sent " + sent("CopyFromCommand").length + " CopyFromCommand calls, not three");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (asked) asked.stop();
            var open = dialog();
            if (open) {
                M.invoke(open, "CancelButton_Click");
                await B.waitFor(function () { return !dialog(); }, 8000, "the dialog's clean-up");
            }
            if (made2) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 1 });
                await B.waitFor(function () { return !padAt(M.root(), 1); }, 10000, "slot 2's delete");
            }
            location.hash = startHash;
            var f3 = await B.fresh();
            out.notes.push("clean-up: a fresh connection lists " + list((f3.obj(M.root().$id) || {}).Pads).length
                + " pads and " + ((f3.obj(settings().$id) || {}).CopyFromDialog ? "an open" : "no") + " Copy From dialog");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
