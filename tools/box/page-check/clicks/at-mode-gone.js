// Opens the left trigger's mode list in the Adaptive Triggers group
// (pages/pad-rumble.js, PadPage.xaml 7741-7855) on a box with the test
// DualSense (tools/linux-probe/uhid-persona.c), and changes
// the slot's type while it is open, which draws the Rumble section again
// whole (pad-rumble.js mount) and takes the list's box off the page. The
// list is the AtModePicker's, whose Popup fades (PopupAnimation Fade,
// PadPage.xaml 612-613). WPF's ComboBox holds the mouse while its list is
// open (ComboBox.cs 217-220), the mouse lets go of an element that leaves
// its window (MouseDevice.cs 688-746 and 787-801, Windows/UIElement.cs
// 2392), and the ComboBox closes as it loses the mouse (ComboBox.cs
// 1651-1686). The run checks that no list stands 250 ms after the box
// left, past the fade's 150 (Popup.cs 2901), and that the close was
// raised once. It writes no records, since 7739's belong to
// adaptive-triggers.js. The controller is deleted at the end, whatever
// happened before. Run it with the settings copied first and
// put back after, and the test DualSense running. The notes name no
// device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, pi = -1;
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function group() { return document.querySelector('#pad-section-host .rumble-section .bare-group-box[data-name="TabAdaptiveTriggers"]'); }
    function card() { var g = group(); return g && g.querySelector(".adaptive-card"); }
    function leftPicker() {
        var c = card(), row = c && c.querySelectorAll(":scope > .setting-row")[0];
        var sel = row && row.querySelector('select[data-ui="ComboBox"]');
        return sel && sel.boxCombo ? sel : null;
    }
    function anyPopup() { return document.querySelectorAll(".ui-combo-popup").length; }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        out.notes.push("connected rows by the test DualSense's names: " + devs.length);
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        pi = made[0];
        await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAdaptiveTriggers === true;
        }, 15000, "the controller's device with adaptive triggers");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 4 && b;
        }, 10000, "the section strip");
        B.click(strip[2], "Rumble & Haptics");
        var sel = await B.waitFor(function () { var q = leftPicker(); return q && shown(q.boxCombo.box) && q; }, 10000, "the left trigger's mode picker");
        // The section draws again on the caps' first changes: wait for a
        // picker that stays.
        await B.sleep(1000);
        sel = await B.waitFor(function () { var q = leftPicker(); return q && shown(q.boxCombo.box) && q; }, 10000, "the left trigger's mode picker after the first draws");

        B.step("the list open as the section draws again");
        var closes = 0;
        sel.addEventListener("dropdownclosed", function () { closes++; });
        sel.boxCombo.box.scrollIntoView({ block: "center", inline: "nearest" });
        await B.sleep(150);
        await B.openList(sel.boxCombo.box, "the left trigger's mode picker");
        var pop = await B.waitFor(function () { return document.querySelector(".ui-combo-popup:not(.closing)"); }, 2000, "the mode list");
        await B.waitFor(function () { return pop.getAnimations().length === 0; }, 2000, "the mode list's fade in");
        M.invoke(M.root(), "ChangeSlotType", { PadIndex: pi, Type: "PlayStation" });
        await B.waitFor(function () { return !sel.isConnected; }, 10000, "the section drawn again for the new type");
        await B.sleep(250);
        if (anyPopup() !== 0) throw new Error(anyPopup() + " lists stand 250 ms after the picker left the page");
        if (closes !== 1) throw new Error("the list gone with its picker raised " + closes + " closes");
        out.notes.push("the mode list was gone 250 ms after its picker left the page, with 1 close raised");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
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
    out.records = [];
    return out;
})()
