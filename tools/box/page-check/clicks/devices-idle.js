// Drives the two power rows of the Devices page's Settings card, Idle
// Disconnect (DevicesPage.xaml 2663-2680) and the Quick Charge switch
// (2685-2696), for a DualSense on Bluetooth, and sets up a macro that ends
// that pad's link. Run it on a board with two DualSense stand-ins plugged
// in, one on Bluetooth and one on a cable, the settings copied first and
// put back after. Whether the link ends is read from the box's log and at
// the link's other end: the page shows no sign of its own, as PadForge
// shows none.
//
// The phases run one at a time, named by --set's phase, and each leaves
// what it set in place.
// - "idle": the wired pad's card has no Idle Disconnect row, and the
//   Bluetooth pad's has it with PadForge's words, 0 at rest. A 1 typed into
//   the box reads back as 1 minute on a fresh connection.
// - "quick": the row's reset puts back 0, and the switch goes on, read back
//   on a fresh connection.
// - "macro": the switch goes off by its reset. A controller is made from
//   the Bluetooth pad, a macro on it records the pad's own button, which the
//   stand-in must be pulsing, and its one step is Disconnect Controller with
//   the Triggering Device it starts with.
// The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var phase = args.phase || "idle";
    var out = B.result("Views/DevicesPage.xaml");
    var focused = false, vm = null;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        idle: "Idle Disconnect", // 1571
        never: "0 means never", // 1572
        idleTip: "Disconnects this Bluetooth controller after this many minutes without input, so it sl", // 1573, its start
        quick: "Disconnect Bluetooth When Plugged In over USB", // 1574
        quickTip: "Quick Charge. When this controller reports it is charging while connected over Bluetooth" // 1575, its start
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function pads(idle) {
        return list(vm.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && /DualSense/.test(String(r.ProductName)) && r.ShowIdleDisconnect === idle;
        });
    }
    function rowElOf(row) {
        return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-row"), function (e) {
            return e.boxRowView && e.boxRowView.row === row;
        })[0];
    }
    function card() { return document.querySelector("#page-devices .dv-settings"); }
    // A card's row by the words of its label.
    function line(words) {
        return Array.prototype.filter.call(card().querySelectorAll(".setting-row"), function (r) {
            var l = r.querySelector(".dv-settings-label");
            return shown(r) && l && l.textContent.indexOf(words) === 0;
        })[0];
    }
    async function pick(row, what) {
        var el = await B.waitFor(function () { return rowElOf(row); }, 8000, "the row of " + what);
        var cell = B.reachable(el.querySelector(".dv-namecell") || el, what);
        var r = cell.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
        await B.waitFor(function () { return vm.SelectedDevice === row; }, 8000, what + "'s pick");
        await B.sleep(500);
    }
    async function reads(row, prop, value) {
        await B.waitFor(function () { return row[prop] === value; }, 8000, prop + " to be " + value);
        var f = await B.fresh();
        if (f.get(row.$id, prop) !== value) throw new Error("a fresh connection reads " + prop + " " + f.get(row.$id, prop) + ", not " + value);
    }
    function resetOf(l, what) {
        var b = l.querySelector('.quiet-reset[data-ui="SettingResetButton"]');
        if (!b) throw new Error("no reset on " + what);
        return b;
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 90000);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/devices";
        vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) ? r.Devices : null; }, 20000, "Root.Devices");
        var radio = await B.waitFor(function () { var p = pads(true); return p.length === 1 && p[0]; }, 15000, "one DualSense with Idle Disconnect");

        if (phase === "idle") {
            var wired = await B.waitFor(function () { var p = pads(false); return p.length === 1 && p[0]; }, 15000, "one DualSense without it");
            B.step("the wired pad's card");
            await pick(wired, "the wired pad");
            if (shown(card()) && line(W.idle)) throw new Error("the wired pad's card has the Idle Disconnect row");
            out.notes.push("the wired pad's card has no Idle Disconnect row, and "
                + (shown(card()) && line(W.quick) ? "has" : "has no") + " Quick Charge row, with ShowQuickCharge " + wired.ShowQuickCharge);
            B.step("the Bluetooth pad's card");
            await pick(radio, "the Bluetooth pad");
            var l = await B.waitFor(function () { return shown(card()) && line(W.idle); }, 8000, "the Idle Disconnect row");
            var q = line(W.quick);
            if (l.querySelector(".dv-settings-label").textContent !== W.idle + W.never) throw new Error("the row reads otherwise");
            if (l.title.indexOf(W.idleTip) !== 0) throw new Error("the row's tooltip reads otherwise");
            if (!q || q.querySelector(".dv-settings-label").title.indexOf(W.quickTip) !== 0) throw new Error("the Quick Charge row or its tooltip is missing");
            var box = l.querySelector("input.dv-number");
            if (box.value !== "0" || q.querySelector("input").checked) throw new Error("the rows are not at rest: " + box.value);
            await B.typeThenLeave(box, "1", "the Idle Disconnect box");
            await reads(radio, "IdleDisconnectMinutes", 1);
            out.records.push({ line: 2663, check: "Idle Disconnect shows for the Bluetooth pad alone, and 1 typed reads back as 1 minute on a fresh connection" });
        } else if (phase === "quick") {
            await pick(radio, "the Bluetooth pad");
            var at = await B.waitFor(function () { return shown(card()) && line(W.idle); }, 8000, "the Idle Disconnect row");
            B.click(resetOf(at, W.idle), "Idle Disconnect's reset");
            await reads(radio, "IdleDisconnectMinutes", 0);
            B.click(line(W.quick).querySelector(".dv-settings-switch"), "the Quick Charge switch");
            await reads(radio, "QuickChargeEnabled", true);
            out.records.push({ line: 2685, check: "the Quick Charge switch reads on, on a fresh connection" });
        } else if (phase === "macro") {
            await pick(radio, "the Bluetooth pad");
            var on = await B.waitFor(function () { return shown(card()) && line(W.quick); }, 8000, "the Quick Charge row");
            if (radio.QuickChargeEnabled === true) {
                B.click(resetOf(on, W.quick), "Quick Charge's reset");
                await reads(radio, "QuickChargeEnabled", false);
            }
            B.step("a controller from the pad");
            var had = S.navItems().map(function (n) { return n.PadIndex; });
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(radio.InstanceGuid) });
            var pi = await B.waitFor(function () {
                var made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (i) { return had.indexOf(i) < 0; });
                return made.length === 1 && { at: made[0] };
            }, 12000, "the controller in the sidebar");
            var pad = await B.waitFor(function () { var p = S.padOf(pi.at); return p && Array.isArray(p.Macros) && p; }, 15000, "the controller's pad");
            location.hash = "#/pad/" + (pi.at + 1);
            await B.section(pi.at, "Macros & Menus");
            var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 8000, "the macros' part switch");
            if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");
            var before = list(pad.Macros).length;
            B.click(await B.waitFor(function () { var b = document.querySelector(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
            var macro = await B.waitFor(function () {
                var s = pad.SelectedMacro;
                return list(pad.Macros).length === before + 1 && s && typeof s === "object" && s;
            }, 8000, "the new macro");
            B.step("Record");
            var record = await B.waitFor(function () { var b = document.querySelector(".macros-inputs button.macros-record"); return shown(b) && b; }, 8000, "Record");
            B.click(record, "Record");
            await B.waitFor(function () { return macro.IsRecordingTrigger === true; }, 4000, "the recording");
            await B.waitFor(function () { return macro.IsRecordingTrigger === false; }, 9000, "the recorder's own stop");
            var inputs = list(macro.TriggerInputItems).length;
            if (inputs !== 1) throw new Error("the trigger holds " + inputs + " inputs");
            B.step("the step");
            B.click(await B.waitFor(function () { var b = document.querySelector(".macro-actions-add"); return shown(b) && b; }, 8000, "Add Action"), "Add Action");
            var action = await B.waitFor(function () { var a = list(macro.Actions)[0]; return a && typeof a === "object" && a; }, 8000, "the new step");
            var fields = await B.waitFor(function () { return document.querySelector(".macro-actions-step.picked .macro-actions-fields"); }, 8000, "the step's fields");
            var choice = list(M.root().MacroTypeCatalog.Choices).filter(function (c) { return c && c.Type === "DisconnectController"; })[0];
            await B.comboPick(fields.querySelector('[data-pf="16036"]'), function (o) { return o.textContent === choice.Label; }, "the Type picker");
            await reads(action, "Type", "DisconnectController");
            await reads(action, "DisconnectTarget", "TriggeringDevice");
            out.records.push({ line: null, check: "a macro on the pad's own button holds a Disconnect Controller step for the triggering device" });
        } else throw new Error("no phase " + phase);
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (focused) await B.focusPage(false);
    }
    if (!out.ok) out.records = [];
    return out;
})()
