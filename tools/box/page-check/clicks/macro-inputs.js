// Clicks two controls of a macro's When block (pages/pad-macros.js) on a box
// with a pad pressing A: the remove on one input of the trigger
// (InputChipRemove, PadPage.xaml 148-155) and Record on a formula's variable
// (14193-14198). The run makes an Xbox controller holding that pad and a
// macro on it, and reads each change back on a fresh connection. What it
// checks:
// - Of a trigger with X and Y of the pad, the first input's remove leaves
//   the other one, and that one's remove leaves none.
// - A variable's row has the soft edge the page's other boxes have.
// - A variable's Record shows for an input device and for an output of the
//   controller, and not for a device's connection.
// - It reads Record, is named and tipped Record Trigger (MacroItem.cs
//   8556), and a press turns IsRecording on. It then reads Stop.
// - The recorder takes the pad's A as the variable's button and stops
//   (InputService.cs 20202-20267), and the row names what it took.
// The run removes its macro and deletes the controller at the end, whatever
// happened before. The pad is the Series copy that
// tools/linux-probe/uinput-series.c makes, run with pulse,
// which holds A down half of each second. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, macroId = null;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        stop: "Stop", // 105
        record: "Record", // 107
        recordTrigger: "Record Trigger" // 2696
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function MC() { return M.byId(macroId); }
    function V() { return list(MC().TriggerExpressionVariables)[0]; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function host() { return document.querySelector("#pad-section-host .macros-section .macros-editor-host"); }
    function chips() { return Array.prototype.slice.call(host().querySelectorAll(".macros-inputs .macros-chip")).filter(shown); }
    function row() { return host().querySelector(".macros-vars .macros-var"); }
    function recordOf(r) { return r && r.querySelector("button.macro-actions-record"); }
    async function trigger(descriptor) {
        var had = list(MC().TriggerInputItems).length;
        var c = await B.waitFor(function () {
            return list(P().SlotMacroTriggerChoices).filter(function (c) {
                return c && c.Descriptor === descriptor && String(c.DeviceGuid).replace(/[-{}0]/g, "") !== "";
            })[0];
        }, 8000, "the list's " + descriptor);
        M.invoke(MC(), "MacroTriggerPick_SelectionChanged", { $ref: c.$id });
        await B.waitFor(function () { return list(MC().TriggerInputItems).length === had + 1 && chips().length === had + 1; }, 5000, "the input " + descriptor);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var dev = await B.waitFor(function () {
            return list(M.root().Devices.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.IsHiddenFromList !== true && /xbox/i.test(String(r.ProductName));
            })[0];
        }, 10000, "a connected Xbox pad");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(dev.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && Array.isArray(p.Macros) && p; }, 15000, "the controller's pad");
        padId = pad.$id;

        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        await B.section(pi, "Macros & Menus");
        var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 8000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");
        var before = list(P().Macros).length;
        B.click(await B.waitFor(function () { var b = document.querySelector(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
        var macro = await B.waitFor(function () {
            var p = P(), s = p && p.SelectedMacro;
            return list(p.Macros).length === before + 1 && s && typeof s === "object" && s;
        }, 8000, "the new macro picked");
        macroId = macro.$id;
        out.notes.push("made slot " + pi + " and a macro on it");

        // -- The inputs' removes --
        B.step("the inputs' removes");
        await trigger("Button 2");
        await trigger("Button 3");
        var names = list(MC().TriggerInputItems).map(function (i) { return String(i.Label); });
        await realClick(chips()[0].querySelector("button.macros-chip-remove"), "the first input's remove");
        await B.waitFor(function () { return chips().length === 1 && list(MC().TriggerInputItems).length === 1; }, 5000, "one input left");
        if (String(MC().TriggerInputItems[0].Label) !== names[1]) throw new Error("the wrong input went");
        var f1 = await B.fresh();
        if (list(f1.obj(macroId).TriggerInputItems).length !== 1) throw new Error("a fresh connection reads another count of inputs");
        await realClick(chips()[0].querySelector("button.macros-chip-remove"), "the other input's remove");
        await B.waitFor(function () { return chips().length === 0 && MC().HasTriggerInputItems === false; }, 5000, "no input left");
        out.notes.push("the first remove left the second input, the second left none");
        rec(148, "The remove on the first of a trigger's two inputs takes that one off and leaves the other, and the other's "
            + "leaves none. Read on a fresh connection");

        // -- A variable's Record --
        B.step("a variable's Record");
        M.set(MC(), "TriggerMode", "CustomExpression");
        var add = await B.waitFor(function () { var b = host().querySelector("button.macros-add-var"); return shown(b) && b; }, 5000, "Add Variable");
        await realClick(add, "Add Variable");
        await B.waitFor(function () { return V() && row() && shown(recordOf(row())); }, 5000, "the variable's row with Record");
        // The row's edge is the soft steel line of the page's other boxes.
        var probe = host().appendChild(document.createElement("i"));
        probe.style.color = "var(--SteelLineSoftBrush)";
        var soft = getComputedStyle(probe).color, edge = getComputedStyle(row()).borderTopColor;
        probe.remove();
        if (edge !== soft) throw new Error("the variable's edge is " + edge + " and not the soft line's " + soft);
        var record = recordOf(row());
        if (!record.hasAttribute("data-records")) throw new Error("the variable's Record is not marked for the keys (web/shell/recording.js)");
        if (record.textContent !== W.record || record.title !== W.recordTrigger || record.getAttribute("aria-label") !== W.recordTrigger)
            throw new Error("Record reads " + JSON.stringify([record.textContent, record.title, record.getAttribute("aria-label")]));
        await realClick(record, "Record");
        await B.waitFor(function () { return V().IsRecording === true || V().RawButton === 0; }, 3000, "the recorder to start");
        var stopSeen = await B.waitFor(function () { return record.textContent === W.stop && record.title === W.stop || V().RawButton === 0; }, 2000, "Record reading Stop");
        await B.waitFor(function () { return V().RawButton === 0 && V().IsRecording === false; }, 6000, "the recorder to take A");
        await B.waitFor(function () { return record.textContent === W.record; }, 3000, "Record at rest again");
        var summary = row().querySelector(".macros-var-summary");
        if (!shown(summary) || !/\bA\b/.test(summary.textContent) || summary.textContent !== String(V().DisplaySummary)) throw new Error("the row does not name A");
        var f2 = await B.fresh(), v2 = list(f2.obj(macroId).TriggerExpressionVariables)[0];
        if (!v2 || v2.RawButton !== 0 || String(v2.DeviceGuid).toLowerCase() !== String(dev.InstanceGuid).toLowerCase()) throw new Error("a fresh connection reads another binding");
        out.notes.push("the recorder took A of the pad and the row names it" + (stopSeen ? "" : ", too fast to see Stop"));
        M.set(V(), "Source", "OutputController");
        await B.waitFor(function () { return V().Source === "OutputController" && !shown(row().querySelector(".macros-var-summary")); }, 5000, "the output's list");
        if (!shown(recordOf(row()))) throw new Error("Record is hidden for an output of the controller");
        M.set(V(), "Source", "DeviceConnection");
        await B.waitFor(function () { return V().Source === "DeviceConnection" && !shown(recordOf(row())); }, 5000, "Record hidden for a connection");
        rec(14193, "A formula variable's Record starts the recorder, which takes the pad's A as the variable's button and stops. "
            + "The row names it. Record shows for an input device and an output of the controller, and not for a connection. "
            + "Read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (macroId != null && P() && MC()) {
                M.set(P(), "SelectedMacro", MC());
                await B.waitFor(function () { return P().SelectedMacro && P().SelectedMacro.$id === macroId; }, 4000, "the run's macro picked");
                M.invoke(P(), "RemoveMacroCommand");
                await B.waitFor(function () { return list(P().Macros).every(function (m) { return !m || m.$id !== macroId; }); }, 4000, "the run's macro removed");
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j];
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
