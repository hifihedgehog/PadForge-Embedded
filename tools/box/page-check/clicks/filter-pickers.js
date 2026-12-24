// The Mappings section's device filter hides a device in every picker of
// the slot's inputs (PadViewModel.cs 1549-1560 and 1808-1814), here the Source
// of an open row (pages/pad-mappings.js) and Trigger Routing's Activator
// (pages/pad-rumble.js), which follow the entries' IsShown
// (padforge.pad.pickerFilter, pages/pad.js). The run makes a controller with
// no device, whose filter has PadForge's one entry for the inputs of no
// device, and deletes it at the end. The page shows Trigger Routing for a
// controller with such triggers alone, so the run gives the page, and not
// the box, that fact. The notes hold counts of the choices.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = false, focused = false, padId = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) { return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function P() { return M.byId(padId); }
    function entries() { return list(P().PickerDeviceFilterEntries).map(deref).filter(Boolean); }
    // The choices a picker offers, its blank one left out.
    function offered(select) { return Array.prototype.filter.call(select.options, function (o) { return o.value !== "" && o.value !== "-1"; }).length; }
    async function show(on) {
        entries().forEach(function (en) { M.set(en, "IsShown", on); });
        await B.waitFor(function () { return entries().every(function (en) { return en.IsShown === on; }); }, 6000, "the entries " + (on ? "shown" : "hidden"));
        await B.sleep(400);
    }
    async function follows(find, what) {
        await show(true);
        var before = offered(await B.waitFor(find, 8000, what));
        await show(false);
        var hidden = offered(find());
        await show(true);
        var after = offered(find());
        out.notes.push(what + ": " + before + ", " + hidden + " with the filter's entry off, " + after + " with it on again");
        if (!before || hidden || after !== before) throw new Error(what + " offers " + before + " choices, " + hidden + " with the filter's entry off and " + after + " with it on again");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a slot: the run needs a box with none");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        var pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1");
        made = true;
        padId = pad.$id;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        var listView = await B.waitFor(function () { return all(".pm-headrow .segment").filter(function (b) { return b.textContent === "List" && b.getClientRects().length; })[0]; }, 15000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");
        await B.waitFor(function () { return all(".pm-row").length && entries().length; }, 10000, "the rows and the filter's entries");
        await B.sleep(2500);
        padforge.mappings.openRow(list(P().Mappings)[0]);
        await follows(function () { return document.querySelector(".pm-inputpicker"); }, "the Source of a row");
        out.records.push({ line: 3164, check: "the filter hides and shows a device's inputs in an open row's Source" });

        M.receive({ op: "change", id: padId, prop: "SelectedDeviceCaps", value: { hasForceFeedback: true, hasImpulseTriggers: true, hasAdaptiveTriggers: true } });
        await B.section(0, "Rumble & Haptics");
        await follows(function () { return all('#pad-section-host select[aria-label="Activator"]')[0]; }, "Trigger Routing's Activator");
        out.records.push({ line: 3164, check: "the filter hides and shows a device's inputs in Trigger Routing's Activator" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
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
