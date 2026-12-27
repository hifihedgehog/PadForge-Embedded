// Types a comma into the left trigger's Anti-Deadzone in Sticks & Triggers
// (pages/pad-sticks.js triggerFirstRows, pages/pad-kit.js commaIsPoint) on a
// box, with the browser's own keys. A comma typed or pasted into a decimal
// number's box is its point (DecimalComma.cs), and a whole number's box
// keeps it.
//
// The run makes slot 1 as Add a Controller's Xbox tile does when the box
// lists no slot (MainWindow.xaml.cs 6264-6281 at bb59658c8), with the page as the
// focused window (focusPage), and checks:
// - "12,5" typed over the box's text reads "12.5" as it is typed, the
//   caret behind the last digit, and the trigger holds 12.5 once the box
//   is left.
// - Pasted text with one comma gets the point, "1,000" and a text with a
//   point or a second comma stay as they are.
// - The same trigger's raw Anti-Deadzone, a whole number, keeps its comma
//   and reads "1,600" as 1600.
// - A mapping's own box (pages/pad-mappings.js valueBox), the Attack Time of
//   the left stick's X axis in the mode Ramped, reads "0,5" as 0.5. A first
//   source takes a mode without an input, so the row needs no device.
// The slot is deleted at the end, whatever happened before. The notes name
// no slot or device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Common/DecimalComma.cs");
    var made = false, focused = false, itemId = null, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function padOf(root) { return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function card() {
        var c = document.querySelector("#pad-section-host .trigger-card");
        if (!c) throw new Error("no trigger card");
        return c;
    }
    async function holds(prop, want, what, id) {
        id = id || itemId;
        await B.waitFor(function () { var i = M.byId(id); return i && i[prop] === want; }, 6000, what);
        var o = (await B.fresh()).obj(id);
        if (!o || o[prop] !== want) throw new Error(what + ": a fresh connection reads " + (o && o[prop]));
    }
    // The browser gives a pasted text to a box in the event of its own that
    // comes before the text goes in, and the page answers it there.
    function paste(input, text) {
        input.focus();
        input.select();
        var e = new InputEvent("beforeinput", { bubbles: true, cancelable: true, inputType: "insertFromPaste", data: text });
        if (input.dispatchEvent(e)) document.execCommand("insertText", false, text);
        return input.value;
    }
    // Opens the row of the left stick's X axis in the List, sets its first
    // source to Ramped and gives back that source's own object, which holds
    // the Attack Time.
    async function ramped(padId) {
        function all(sel) { return Array.prototype.filter.call(document.querySelectorAll(sel), shown); }
        var row = list(M.byId(padId).Mappings).map(deref).filter(function (r) { return r && r.TargetSettingName === "LeftThumbAxisX"; })[0];
        if (!row) throw new Error("the controller has no mapping for the left stick's X axis");
        B.click(all(".pm-headrow .segment").filter(function (b) { return b.textContent === "List"; })[0], "the Mappings card's List");
        var band = await B.waitFor(function () { return all('.pm-band[data-cat="LeftStick"]')[0]; }, 8000, "the left stick's group");
        if (band.getAttribute("aria-expanded") !== "true") B.click(band, "the left stick's group");
        function line() { return all(".pm-row").filter(function (r) { return r.querySelector(".pm-name").textContent === row.TargetLabel; })[0]; }
        await B.waitFor(line, 5000, "the row of the left stick's X axis");
        if (!line().classList.contains("open")) B.click(line().querySelector(".pm-chevron"), "the row's options");
        var mode = await B.waitFor(function () { return document.querySelector('.pm-row.open .pm-details select[data-ek="mode"]'); }, 5000, "the source's mode");
        await B.comboPick(mode, function (o) { return o.value === "Ramped"; }, "the source's mode");
        return B.waitFor(function () { var h = deref(row.ModeHolder); return h && h.Kind === "Ramped" && h; }, 6000, "the mode Ramped");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline((window.__boxClick || {}).limitMs || 120000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a slot: the run runs only on a slot it makes");
        B.step("slot 1");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        made = true;
        var pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[1];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "Sticks & Triggers");
        itemId = (await B.waitFor(function () {
            var p = M.byId(pad.$id);
            return p && deref(list(p.TriggerConfigs)[0]);
        }, 8000, "the slot's first trigger")).$id;
        var box = await B.waitFor(function () {
            var i = card().querySelector(".first-rows > .setting-row:nth-child(2) input.field-value-edit");
            return shown(i) && i;
        }, 10000, "the left trigger's Anti-Deadzone box");

        B.step("a typed comma");
        B.reachable(box, "the Anti-Deadzone box");
        box.focus();
        box.select();
        await B.typeKeys(box, "12,5", "12.5", "the Anti-Deadzone box");
        if (box.selectionStart !== 4 || box.selectionEnd !== 4) throw new Error("the caret stands at " + box.selectionStart + " to " + box.selectionEnd);
        await B.leave(box);
        await holds("AntiDeadZone", 12.5, "the typed 12,5");
        rec(55, "a comma typed into a double's box goes in as its point, at the caret (OnTyped), and 12,5 is 12.5 on the box");

        B.step("a pasted comma");
        [["7,25", "7.25"], ["1,000", "1,000"], ["1.000,5", "1.000,5"], ["1,000,000", "1,000,000"], ["0,125", "0.125"]].forEach(function (t) {
            var got = paste(box, t[0]);
            if (got !== t[1]) throw new Error("the box reads " + JSON.stringify(got) + " after " + JSON.stringify(t[0]) + " was pasted, not " + JSON.stringify(t[1]));
        });
        await B.leave(box);
        await holds("AntiDeadZone", 0.125, "the pasted 0,125");
        rec(72, "pasted text with one comma and no point gets the point (OnPasting), and a grouped thousand and a text with a point or a second comma stay (WithPoint)");

        B.step("a whole number");
        var raw = card().querySelector(".trigger-more input.dz-digit-edit.edit-lead");
        if (!shown(raw)) {
            B.click(card().querySelector(".more-row .fold-head"), "the trigger's More");
            raw = await B.waitFor(function () {
                var i = card().querySelector(".trigger-more input.dz-digit-edit.edit-lead");
                return shown(i) && i;
            }, 5000, "the trigger's raw Anti-Deadzone box");
        }
        await B.sleep(100);
        B.reachable(raw, "the raw Anti-Deadzone box");
        raw.focus();
        // After a key the page puts back the box's own selection, a moment
        // behind the focus (pages/pad-kit.js textSelection).
        await B.sleep(100);
        raw.select();
        await B.typeKeys(raw, "1,600", "1,600", "the raw Anti-Deadzone box");
        await B.leave(raw);
        await holds("AntiDeadZoneDigit", 1600, "the typed 1,600");
        rec(88, "a whole number's box keeps its comma (ReadsADecimal), so 1,600 is 1600");

        B.step("a mapping's box");
        B.click(document.querySelectorAll(".section-strip-button")[0], "Mappings");
        await B.waitFor(function () { return shown(document.querySelector(".pm-headrow")); }, 15000, "the slot's Mappings");
        await B.sleep(1000);
        var source = await ramped(pad.$id);
        if (source.ParamAttackTime === 0.5) throw new Error("the Attack Time is 0.5 before anything is typed");
        var attack = await B.waitFor(function () {
            var i = document.querySelector('.pm-row.open .pm-details input.dz-value-edit[data-ek="Reset_MappingSourceItem_ParamAttackTime_4288-box"]');
            return shown(i) && i;
        }, 5000, "the mapping's Attack Time box");
        B.reachable(attack, "the mapping's Attack Time box");
        attack.focus();
        await B.sleep(100);
        attack.select();
        await B.typeKeys(attack, "0,5", "0.5", "the mapping's Attack Time box");
        await B.leave(attack);
        await holds("ParamAttackTime", 0.5, "the typed 0,5", source.$id);
        rec(55, "a mapping's own decimal box takes a comma as the point too, and 0,5 is 0.5 on the box");
        var back = document.querySelector('.pm-row.open .pm-details input.dz-value-edit[data-ek="Reset_MappingSourceItem_ParamReverseMultiplier_4296-box"]');
        if (!shown(back)) throw new Error("the ramp has no box for the faster way back");
        for (var i = 0; i < 2; i++) {
            var to = [2.25, 2][i];
            M.set(source, "ParamReverseMultiplier", to);
            try { await B.waitFor(function () { return back.value === String(to); }, 5000, "the box"); }
            catch (e) { throw new Error("the box reads " + JSON.stringify(back.value) + " for " + to); }
        }
        rec(5881, "the ramp's faster way back shows two decimals at most: 2.25, then 2");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            if (made) {
                await B.waitFor(function () { return padOf(M.root()); }, 30000, "the run's slot");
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
