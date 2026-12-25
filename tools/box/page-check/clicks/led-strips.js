// Checks what a box with no strip device can show of the LED Strips card
// (pages/pad-lights.js, ledStripsCard and stripRow, PadPage.xaml
// 12389-12426) and the clear button the card's NumberBox brings to the
// shared one (controls/controls.js, kinds.NumberBox with data-clear). The
// card itself shows only for a lit device whose map lists strips, and the
// box lists no HID collections, so no row is
// drawn here. Run it on a board with its settings copied first and put back
// after, where the box lists no controller: the run makes an Xbox
// controller with no device and deletes it at the end, whatever happened
// before. What it checks:
// - The controller's device facts carry ledStripsCard, false, as the box's
//   SyncLedStripsCard leaves its card with no strips to show
//   (PadPage.xaml.cs 5697-5711), its LedStrips holds no rows, and its
//   device config offers ResetLedStripCountsCommand, read on a fresh
//   connection as well. A controller with no device has no Lights & Sound
//   section to open.
// - A NumberBox with data-clear, made here: its clear button hides while
//   the box has no focus, shows once it has the focus and text, keeps the
//   focus in the box when pressed, empties the text and hides, and the
//   box reads no value on Enter, with one change. A number typed then
//   reads on Enter, and the button hides when the focus leaves
//   (TextBox.cs 177-255, NumberBox.xaml 110-126 and 224-227, wpfui
//   4.3.0).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell, UI = window.BoxUI;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, host = null, focused = false, made = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function type(input, text) {
        input.value = text;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    function keyUp(input, key) {
        input.dispatchEvent(new KeyboardEvent("keyup", { key: key, code: key, bubbles: true, cancelable: true }));
    }

    try {
        if (!B || !M || !S || !UI) throw new Error("the kit, the page's model, the shell or the controls are missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems);
        }, 20000, "the graph's controllers");
        await B.focusPage(true);
        focused = true;

        // -- The box's side --
        B.step("the box's side");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        M.invoke(M.root(), "CreateController", { Type: "Xbox" });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        out.notes.push("made slot " + pi + " with no device");
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && typeof p.SelectedDeviceCaps === "object" && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the first controller's device facts");
        var caps = pad.SelectedDeviceCaps;
        if (caps.ledStripsCard !== false) throw new Error("ledStripsCard reads " + JSON.stringify(caps.ledStripsCard) + ", not false");
        if (!pad.LedStrips || typeof pad.LedStrips !== "object" || !Array.isArray(pad.LedStrips.Rows) || pad.LedStrips.Rows.length !== 0)
            throw new Error("the pad's LedStrips is not an object with no rows");
        if (list(pad.DeviceConfig.$commands).indexOf("ResetLedStripCountsCommand") < 0)
            throw new Error("the device config offers no ResetLedStripCountsCommand");
        var f = await B.fresh();
        var fcaps = f.get(pad.$id, "SelectedDeviceCaps"), fstrips = f.get(pad.$id, "LedStrips");
        if (!fcaps || fcaps.ledStripsCard !== false) throw new Error("a fresh connection reads ledStripsCard otherwise");
        if (!fstrips || !Array.isArray(fstrips.Rows) || fstrips.Rows.length !== 0) throw new Error("a fresh connection reads LedStrips otherwise");
        out.notes.push("hasPeripheralLighting " + (caps.hasPeripheralLighting === true) + ", ledStripsCard false, LedStrips rows 0");

        // -- The clear button --
        B.step("the clear button");
        host = document.createElement("div");
        host.style.cssText = "position:fixed;left:40px;top:40px;z-index:100000;padding:8px;background:#202020";
        var box = document.createElement("span");
        box.className = "ui-field";
        box.setAttribute("data-ui", "NumberBox");
        box.setAttribute("data-min", "0");
        box.setAttribute("data-max", "120");
        box.setAttribute("data-clear", "");
        var input = document.createElement("input");
        input.type = "text";
        input.value = "7";
        box.appendChild(input);
        host.appendChild(box);
        document.body.appendChild(host);
        UI.upgrade(host);
        var clear = box.querySelector(".ui-clear"), spins = box.querySelectorAll(".ui-spin");
        if (!clear || spins.length !== 2) throw new Error("the box has " + (clear ? 1 : 0) + " clear buttons and " + spins.length + " spin buttons");
        if (clear.nextElementSibling !== spins[0]) throw new Error("the clear button does not stand before the spin buttons");
        if (!clear.hidden) throw new Error("the clear button shows while the box has no focus");
        var changes = 0;
        input.addEventListener("change", function () { changes++; });
        input.focus();
        await B.sleep(0);
        if (document.activeElement !== input) throw new Error("the box did not take the focus");
        if (clear.hidden) throw new Error("the clear button hides while the box has the focus and text");
        type(input, "");
        if (!clear.hidden) throw new Error("the clear button shows over no text");
        type(input, "12");
        if (clear.hidden) throw new Error("the clear button hides after typing");
        await realClick(clear, "the clear button");
        await B.sleep(50);
        if (input.value !== "") throw new Error("the clear button left the text " + JSON.stringify(input.value));
        if (document.activeElement !== input) throw new Error("the clear button took the focus");
        if (!clear.hidden) throw new Error("the clear button shows after emptying the text");
        if (changes !== 0) throw new Error("the clear button raised " + changes + " changes");
        keyUp(input, "Enter");
        await B.sleep(0);
        if (box.boxNumber.value !== null || changes !== 1) throw new Error("Enter read " + JSON.stringify(box.boxNumber.value) + " with " + changes + " changes");
        type(input, "5");
        keyUp(input, "Enter");
        await B.sleep(0);
        if (box.boxNumber.value !== 5 || changes !== 2) throw new Error("Enter read " + JSON.stringify(box.boxNumber.value) + " with " + changes + " changes");
        if (clear.hidden) throw new Error("the clear button hides with the focus and text");
        await B.leave(input);
        await B.sleep(0);
        if (!clear.hidden) throw new Error("the clear button shows after the focus left");
        out.notes.push("the clear button: hidden without the focus, shown with the focus and text, the text emptied with the focus kept, no value read on Enter, hidden once the focus left");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        if (host && host.parentNode) host.parentNode.removeChild(host);
        try {
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
