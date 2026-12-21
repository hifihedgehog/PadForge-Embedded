// Checks that the box's Xbox 360 layout picks (model/Xbox360Layout.cs,
// pages/pad.js renderPreset) move with their slots when a slot below them
// is deleted: PadForge moves each slot above a deleted one down into the
// index it frees (InputService.cs OnSlotDeleted, CompactSlotsForGaps). It
// makes three Xbox slots with no device, so no pad reaches the box's port,
// puts each on the Xbox 360 wired profile, picks the interface alone on
// the first and the third through the page's picker, deletes the first,
// and checks that the two left show the picks they had: four interfaces
// on the slot that moved into the first's index and the interface alone
// on the one after it. Run it on a box with the settings copied first and
// put back after. The slots it made are deleted at the end, from the
// highest index down. It writes no record, since line 162's belongs to
// xbox360-layout.js. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("tools/box/model/Xbox360Layout.cs");
    var startHash = location.hash, made = [], focused = false;
    var ALONE = "gamepad", FOUR = "four", WIRED = "xbox-360-wired";

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function bar(pi) { var p = S.padOf(pi); return p && p.Xbox360LayoutBar; }
    function nameOf(b, id) {
        var c = list(b && b.Choices).filter(function (x) { return x && x.Id === id; });
        return c.length === 1 ? c[0].Name : null;
    }
    function picker() {
        var sel = document.querySelector(".pad-layout-label + .pad-preset-picker select");
        return sel && sel.boxCombo && shown(sel.boxCombo.box) ? sel : null;
    }

    // Shows slot pi's page and waits for the box's layout pick on it.
    async function open(pi) {
        location.hash = "#/pad/" + (pi + 1);
        await B.waitFor(function () { var b = bar(pi); return b && b.Shown === true && picker() && b; }, 15000,
            "slot " + (pi + 1) + "'s layout pick");
        await B.sleep(800);
        return await B.waitFor(picker, 10000, "slot " + (pi + 1) + "'s layout picker after the first draws");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000,
            "the graph's controllers");
        out.notes.push("the box lists " + S.navItems().length + " controllers at the start");
        await B.focusPage(true);
        focused = true;

        for (var k = 0; k < 3; k++) {
            B.step("slot " + (k + 1) + " made");
            var before = S.navItems().map(function (n) { return n.PadIndex; });
            M.invoke(M.root(), "CreateController", { Type: "Xbox" });
            var pi = await B.waitFor(function () {
                var now = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
                return now.length === 1 ? now[0] + 1 : 0;
            }, 10000, "slot " + (k + 1) + " in the sidebar") - 1;
            made.push(pi);
            M.set(await B.waitFor(function () { return S.padOf(pi); }, 10000, "slot " + (pi + 1) + "'s pad in the graph"), "ProfileId", WIRED);
            await B.waitFor(function () { var b2 = bar(pi); return b2 && b2.Shown === true; }, 15000,
                "slot " + (pi + 1) + " on the Xbox 360 wired profile");
            if (k === 1) continue;
            var sel = await open(pi);
            await B.comboPick(sel, function (o) { return o.value === ALONE; }, "slot " + (pi + 1) + "'s layout picker");
            await B.waitFor(function () { return bar(pi).Layout === ALONE; }, 10000, "the box's answer on slot " + (pi + 1));
        }
        made.sort(function (x, y) { return x - y; });
        var low = made[0];
        var held = made.map(function (p) { return bar(p).Layout; });
        if (held.join() !== [ALONE, FOUR, ALONE].join()) throw new Error("the made slots hold " + held.join(", ") + " before the delete");
        out.notes.push("before the delete, the three slots hold: " + held.map(function (v) { return nameOf(bar(low), v); }).join(", "));

        B.step("the first made slot deleted");
        var count = S.navItems().length;
        M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: low });
        await B.waitFor(function () { return S.navItems().length === count - 1; }, 30000, "the delete");
        made.pop();
        await B.sleep(1500);
        var after = made.map(function (p) { var b3 = bar(p); return b3 && b3.Layout; });
        out.notes.push("after it, the two left hold: " + after.map(function (v) { return nameOf(bar(low), v); }).join(", "));
        if (after.join() !== [FOUR, ALONE].join()) throw new Error("the two slots left hold " + after.join(", ") + ", not four and the interface alone");
        // The picker of the slot that moved into the freed index shows the
        // pick it had.
        var moved = await open(low);
        if (B.comboShows(moved) !== nameOf(bar(low), FOUR)) throw new Error("the moved slot's picker shows the wrong item");
        out.notes.push("the moved slot's picker shows " + B.comboShows(moved));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
        out.records = [];
    } finally {
        try {
            if (focused) await B.focusPage(false);
            // From the highest index down: a delete moves the slots above
            // it down into the index it frees.
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 30000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.records = [];
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
