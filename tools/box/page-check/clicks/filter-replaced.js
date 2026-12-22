// Clicks a device's box in the mapping list's device filter just after the
// box has built the filter's entries anew, while the page still shows the
// old ones (pages/pad-mappings.js, fillFilter and wantShown).
//
// PadForge clears and builds PickerDeviceFilterEntries on each refresh of a
// slot's inputs (RebuildPickerDeviceFilterEntries, PadViewModel.cs
// 1767-1786, from InputService.cs 9311-9313), and in PadForge the click and
// the list share the UI thread, so a click reaches the entry that is live
// (IsShown and OnPickerEntryToggled, 1824-1828 and 1808-1814). The page's
// write goes to the entry it holds. The run changes the slot's type, which
// builds the entries anew (OnMappingsRebuilt, InputService.cs 11332-11348),
// keeps back what the box sends from there on, clicks, then lets it through
// in its order, as a slower connection would. The same goes for an input
// picked from a source's list, which that refresh builds anew too
// (PopulateAvailableInputs, 9056-9330). There the slot's own copy, pasted
// back, builds the lists anew and keeps the rows (ShowRows, 9504-9512).
// The checks, each on a fresh connection and in the popup:
// - A click with the mouse unticks the box, and the box's new entry reads
//   not shown.
// - A click with the popup closed right after it ticks it again.
// - A click as the Space key gives one unticks it.
// - A click while nothing is replaced ticks it, with one write.
// - An input picked for the first row, just after the lists were built anew,
//   is the one the row reads.
// It makes slot 1 when the box lists no slot and deletes it at the end,
// whatever happened before. The notes give counts and true or false only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml"), made = false, startHash = location.hash, focused = false;
    var receive = null, queue = null, fails = [], type = "Xbox";

    function list(v) { return Array.isArray(v) ? v : []; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function shown(n) { return !!n && n.getClientRects().length > 0; }
    function pad() { return list((M.root() || {}).Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function entries() { return list((pad() || {}).PickerDeviceFilterEntries).map(deref).filter(Boolean); }
    function ids() { return entries().map(function (e) { return e.$id; }).join(","); }
    function button() { return document.querySelector("#pad-section-host .pm-toggle"); }
    function pop() { var p = document.querySelector(".pm-filter-pop"); return shown(p) ? p : null; }
    function box() { var p = pop(); return p && p.querySelector("input[type=checkbox]"); }
    async function press(n) {
        var r = n.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function still() {
        var last = "", since = Date.now();
        await B.waitFor(function () {
            var now = ids();
            if (now !== last) { last = now; since = Date.now(); }
            return last !== "" && Date.now() - since >= 1500;
        }, 20000, "the filter's entries to hold still");
    }
    // The section's List view, which holds the filter's button. A change of
    // type draws the section again.
    async function listView() {
        await B.waitFor(function () {
            if (shown(button())) return true;
            var radios = document.querySelectorAll("#pad-section-host [role=radio]");
            for (var i = 0; i < radios.length; i++)
                if (radios[i].textContent.trim() === "List" && shown(radios[i]) && radios[i].getAttribute("aria-checked") !== "true") radios[i].click();
            return false;
        }, 8000, "the filter button in the List view");
        await B.sleep(200);
    }
    async function open() {
        if (pop()) return;
        await listView();
        await press(button());
        await B.waitFor(pop, 3000, "the filter's popup");
        await B.sleep(60);
    }
    // What a fresh connection reads of the entry the page's first box is on.
    async function boxShows(key) {
        var f = await B.fresh(), p = f.obj(pad().$id);
        var e = list(p && p.PickerDeviceFilterEntries).map(function (v) { return v && v.$ref !== undefined ? f.obj(v.$ref) : v; })
            .filter(function (x) { return x && x.Key === key; })[0];
        return e ? e.IsShown : undefined;
    }

    function changeType() {
        type = type === "Xbox" ? "PlayStation" : "Xbox";
        M.invoke(M.root(), "ChangeSlotType", { PadIndex: 0, Type: type });
    }
    // Runs act once the box has built the entries anew, by builds, and before
    // the page hears of it.
    async function between(act, builds) {
        var before = ids();
        queue = [];
        var got = new Promise(function (resolve, reject) {
            var timer = setTimeout(function () { reject(new Error("the entries were not built anew in 10 s")); }, 10000);
            M.receive = function (m) {
                queue.push(m);
                if (m.op !== "change" || m.prop !== "PickerDeviceFilterEntries") return;
                clearTimeout(timer);
                resolve();
            };
        });
        builds();
        await got;
        // Past the box's own flush, so the old entries are gone from the
        // connection's record.
        await B.sleep(200);
        if (ids() !== before) throw new Error("the page had the new entries already");
        await act();
        await B.sleep(250);
        var held = queue;
        queue = null;
        M.receive = receive;
        held.forEach(function (m) { receive(m); });
        if (ids() === before) throw new Error("the page still holds the old entries");
    }

    try {
        B.deadline(args.limitMs || 150000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a slot");
        receive = M.receive;
        B.step("slot 1");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(pad, 10000, "slot 1 on the graph");
        made = true;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        await B.waitFor(function () { return document.querySelector("#pad-section-host .pm-toggle"); }, 15000, "the Mappings section");
        await listView();
        await still();
        var key = entries()[0].Key;
        out.notes.push("the filter lists " + entries().length + " entry with a key: " + (typeof key === "string"));
        if (entries()[0].IsShown !== true) throw new Error("the first entry does not read shown at the start");

        var cases = [
            ["a click with the mouse", false, async function () { await press(box().closest("label")); }],
            ["a click, then the popup closed", true, async function () { await press(box().closest("label")); await B.press(box(), "Escape", "the first box"); if (pop()) throw new Error("Escape left the popup open"); }],
            ["a click as Space gives one", false, async function () { box().focus(); box().click(); }]
        ];
        for (var c = 0; c < cases.length; c++) {
            B.step(cases[c][0]);
            await still();
            await open();
            var wasTicked = box().checked, want = cases[c][1];
            // Where an earlier case failed, the box is first put where this
            // one starts.
            if (wasTicked === want) {
                box().click();
                await B.sleep(700);
            }
            await between(cases[c][2], changeType);
            await B.sleep(1400);
            var on = await boxShows(key);
            await open();
            var ticked = box().checked;
            out.notes.push(cases[c][0] + ": the box's new entry reads shown " + on + ", the page's box ticked " + ticked + ", for " + want);
            if (on !== want || ticked !== want) fails.push(cases[c][0]);
        }

        // An input for the first row's source, picked as its picker picks it
        // (pages/pad-mappings.js, inputPicker): the box's member and the
        // page's both read the one picked, from the list as it now is.
        B.step("an input picked from a source's list");
        await still();
        function row() { return deref(list(pad().Mappings)[0]); }
        function inputs() { return list(row().AvailableInputs).map(deref).filter(function (c) { return c && typeof c.Descriptor === "string" && c.Descriptor !== ""; }); }
        await B.waitFor(function () { return row() && inputs().length > 1; }, 10000, "the first row's inputs");
        M.invoke(pad(), "CopySettingsCommand");
        await B.sleep(600);
        var choice = inputs()[1], names = [choice.Descriptor, choice.DeviceGuid].join("|"), rowId = row().$id;
        await between(async function () { M.set(row(), "SelectedInput", choice); },
            function () { M.invoke(pad(), "PasteSettingsCommand"); });
        await B.sleep(1400);
        if (row().$id !== rowId) throw new Error("the paste built the rows anew");
        function reads(c) { return c && typeof c === "object" ? [c.Descriptor, c.DeviceGuid].join("|") : ""; }
        var f2 = await B.fresh(), r2 = f2.obj(row().$id), s2 = r2 && r2.SelectedInput;
        if (s2 && s2.$ref !== undefined) s2 = f2.obj(s2.$ref);
        var held2 = reads(s2) === names, live = inputs().indexOf(deref(row().SelectedInput)) >= 0;
        out.notes.push("an input picked from a source's list: the box's row reads it " + held2 + ", the page's pick is one of the list's " + live);
        if (!held2 || !live) fails.push("an input picked from a source's list");

        // With nothing replaced, one click is one write.
        B.step("a click with nothing replaced");
        await still();
        await open();
        var start = box().checked, mine = 0, id = entries()[0].$id, set = M.set;
        M.set = function (o, p, v) { if (o && p === "IsShown") mine++; return set.call(M, o, p, v); };
        try {
            await press(box().closest("label"));
            await B.sleep(1400);
        } finally { M.set = set; }
        var end = await boxShows(key);
        out.notes.push("a click with nothing replaced: " + mine + " write, shown " + end + " from " + start);
        if (mine !== 1 || end !== !start || box().checked !== end) fails.push("a click with nothing replaced");
        if (end !== true) {
            await press(box().closest("label"));
            await B.sleep(700);
        }
        if ((await boxShows(key)) !== true) fails.push("the entry put back");
        if (fails.length) throw new Error(fails.length + " writes lost or doubled: " + fails.join("; "));
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            if (receive) {
                M.receive = receive;
                if (queue) { var left = queue; queue = null; left.forEach(function (m) { receive(m); }); }
            }
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !list(M.root().Pads).length; }, 10000, "the slot's delete");
            }
            location.hash = startHash;
            if (focused) await B.focusPage(false);
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
