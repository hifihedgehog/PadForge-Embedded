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
    async function holds(prop, want, what) {
        await B.waitFor(function () { var i = M.byId(itemId); return i && i[prop] === want; }, 6000, what);
        var o = (await B.fresh()).obj(itemId);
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

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline((window.__boxClick || {}).limitMs || 120000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a slot: the run runs only on a slot it makes");
        B.step("slot 1");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        var pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
        made = true;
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
