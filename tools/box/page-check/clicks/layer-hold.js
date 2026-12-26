// Checks how a finger opens a layer tab's menu (pages/pad-mappings.js,
// makeTab), which a mouse opens with its right button:
// - A finger that rests on a tab opens its menu there. The menu stays when
//   the finger lifts, and the tab under it is not picked.
// - A tap picks the tab and opens no menu.
// - A finger that slips away before the time is over opens none.
// - It works in a browser that raises no contextmenu for a finger's hold,
//   Safari on an iPhone for one. The run keeps that event from the page
//   for it.
// The run makes an Xbox controller on slot 1 and a layer, through the box's
// calls for PadForge's Shift Layer window as clicks/layer-tabs.js does, and
// deletes both. The box has to list no slot.
// A busy computer hands a finger's steps over late. So the run waits for
// what the page has heard, and a slip or a tap that reached it only after a
// hold's time is made again.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml"), args = window.__boxClick || {};
    var pad = null, made = false, focused = false, touching = false, startHash = location.hash, native = 0, block = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf() { return list(M.root() && M.root().Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function now() { return M.byId(pad.$id); }
    function layers() { return list(now().LayerTabs).map(deref).filter(function (t) { return t && t.LayerMask !== "Base"; }); }
    function tab(mask) { return document.querySelector('button.segment[data-mask="' + mask + '"]'); }
    function menu() { return document.querySelector(".kit-menu-popup"); }
    function send(type, x, y) { window.cdpTouch(JSON.stringify({ type: type, x: x, y: y })); }
    function middle(el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
    function record(check) { out.records.push({ line: 3066, check: check }); }
    function heard(e) {
        if (!e.isTrusted) return;
        native++;
        if (block) { e.stopImmediatePropagation(); e.preventDefault(); }
    }
    async function closeMenu() {
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        if (menu()) (document.activeElement || document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        await B.waitFor(function () { return !menu(); }, 3000, "Escape to close the menu");
    }
    // A finger down at a place, and up again, as the page hears both.
    async function down(at) {
        finger = B.hearFinger();
        send("touchStart", at[0], at[1]);
        await B.waitFor(function () { return finger.down; }, 5000, "the page to hear the finger");
    }
    async function up() {
        send("touchEnd", 0, 0);
        try { await B.waitFor(function () { return finger.up; }, 5000, "the page to hear the finger lift"); }
        finally { finger.stop(); }
    }
    // Runs a finger's step that has to be over before the page takes it for
    // a hold, until it was. step returns how long it took, by the page.
    async function quick(what, step) {
        for (var i = 0; i < 6; i++) {
            M.set(now(), "ActiveLayerMask", "Base");
            await B.waitFor(function () { return now().ActiveLayerMask === "Base"; }, 5000, "Base to be shown");
            if (await step() < SOON) return;
            await B.sleep(900);
            if (menu()) await closeMenu();
        }
        throw new Error("the computer is too busy for " + what + ": the page heard it after a hold's time, six times over");
    }
    async function holds(what) {
        var before = now().ActiveLayerMask, at = middle(tab(mask)), open = true;
        await down(at);
        try { await B.waitFor(menu, 5000, "the menu"); } catch (e) { open = false; }
        await up();
        await B.sleep(500);
        if (!open) throw new Error("a finger that rests on a layer's tab opens no menu, " + what);
        if (!menu()) throw new Error("the menu goes as the finger lifts, " + what);
        if (now().ActiveLayerMask !== before) throw new Error("the finger that opened the menu picked the tab too, " + what);
        var items = menu().querySelectorAll(".kit-menu-item").length, box = menu().querySelector(".kit-menu").getBoundingClientRect();
        if (items !== 6) throw new Error("the menu has " + items + " items, " + what);
        out.notes.push(what + ": the menu's corner " + Math.round(box.left - at[0]) + "," + Math.round(box.top - at[1]) + " from the finger, contextmenu raised " + native + " times");
        await closeMenu();
    }

    var mask = "", finger = null;
    var SOON = 450; // a hold's time is 600 (HOLD_MS, pages/pad-mappings.js)
    var SLIP = 14;  // a held finger may slip 10 (HOLD_SLIP), and Chromium scrolls from 15 on
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 90000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a slot: the run needs a box with none");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        pad = await B.waitFor(padOf, 10000, "slot 1");
        made = true;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        await B.waitFor(function () { return document.querySelector('button.segment[data-mask="Base"]') || document.querySelector(".section-strip-button"); }, 10000, "the controller's page");
        B.step("a layer");
        M.invoke(now(), "AddShiftLayer_Click");
        var w = await B.waitFor(function () { var x = now().ShiftDialog; return x && typeof x === "object" && M.byId(x.$id); }, 8000, "the Shift Layer window");
        M.set(w, "LayerNameBoxText", "PageCheckHold");
        var pick = null;
        list(M.byId(w.$id).InputComboGroups).some(function (g) {
            var items = list((deref(g) || {}).Items);
            if (items.length) pick = items[0];
            return !!pick;
        });
        if (!pick) throw new Error("the window's input picker lists no input");
        M.set(M.byId(w.$id), "InputComboSelectedItem", pick);
        await B.waitFor(function () { var x = M.byId(w.$id); return x.InputPlaceholderVisible === false && x.LayerNameBoxText === "PageCheckHold"; }, 5000, "the window's name and input");
        M.invoke(M.byId(w.$id), "SaveButton_Click");
        mask = await B.waitFor(function () { return !now().ShiftDialog && layers().length && layers()[0].LayerMask; }, 8000, "the layer");
        await B.waitFor(function () { return tab(mask) && tab("Base"); }, 8000, "the layer's tab");
        M.set(now(), "ActiveLayerMask", "Base");
        await B.waitFor(function () { return now().ActiveLayerMask === "Base" && tab("Base").getAttribute("aria-checked") === "true"; }, 5000, "Base to be shown");
        tab(mask).scrollIntoView({ block: "center" });
        await B.sleep(400);

        await B.touchScreen(true);
        touching = true;
        window.addEventListener("contextmenu", heard, true);
        B.step("a finger that rests");
        await holds("with the browser's own contextmenu");
        block = true;
        await holds("without one");
        record("a finger that rests on a layer's tab opens its menu, which stays as it lifts, and the tab is not picked");

        B.step("a finger that slips");
        await quick("a slip", async function () {
            var at = middle(tab(mask));
            await down(at);
            send("touchMove", at[0] + 60, at[1]);
            await B.waitFor(function () { return finger.moved || finger.cancels; }, 5000, "the page to hear the slip");
            var took = finger.moved - finger.down;
            await B.sleep(900);
            var open = !!menu();
            await up();
            await B.sleep(300);
            if (open && took < SOON) throw new Error("a finger that slipped away opened the menu");
            return took;
        });
        B.step("a finger that slips and stays on the tab");
        await quick("a short slip", async function () {
            var at = middle(tab(mask));
            await down(at);
            send("touchMove", at[0] + SLIP, at[1]);
            await B.waitFor(function () { return finger.moved || finger.cancels; }, 5000, "the page to hear the short slip");
            if (!finger.moved) throw new Error("the browser took a slip of " + SLIP + " pixels for a scroll");
            var took = finger.moved - finger.down;
            await B.sleep(900);
            var open = !!menu();
            await up();
            await B.sleep(300);
            if (open && took < SOON) throw new Error("a finger that slipped " + SLIP + " pixels opened the menu");
            return took;
        });
        B.step("a tap");
        await quick("a tap", async function () {
            var heard = await B.touchDrag([middle(tab(mask))]);
            return heard.up - heard.down;
        });
        await B.waitFor(function () { return now().ActiveLayerMask === mask; }, 5000, "a tap to pick the tab");
        await B.sleep(900);
        if (menu()) throw new Error("a tap opened the menu");
        record("a tap picks the tab, and neither a tap nor a finger that slips opens the menu");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            window.removeEventListener("contextmenu", heard, true);
            if (touching) await B.touchScreen(false);
            if (focused) await B.focusPage(false);
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padOf(); }, 10000, "the slot's delete");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + String(e && e.message || e);
        }
    }
    return out;
})()
