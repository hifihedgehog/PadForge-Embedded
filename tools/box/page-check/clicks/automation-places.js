// Checks what Automation shows outside its own page (PadForge at
// bb59658c8), on a box with Automation off and no program allowed, while
// page-check/automation-program.py runs one program there at Send Inputs
// that declares the device "PadForge Pad" and sets the value padforge_value:
//
// - Home's tile (HomePage.xaml 1537): it stands in Extras in Use while
//   Automation is on, says what the page says, and opens the page.
// - Details' Script ID on the Devices page (DevicesPage.xaml 2980-2998):
//   the device's ScriptId, and Copy, which puts it on the clipboard and
//   leaves its note.
// - A macro variable's Script Value source (PadPage.xaml 14131 and
//   14145-14156): the name picked from the values programs have set, one
//   typed, and the reset.
// - Profiles' External Control (ProfilesPage.xaml 817-854): what programs
//   may do now, and Open Automation.
//
// The program's question is answered with Allow on the card over Home. The
// run makes slot 1 where the box lists no controller, and takes the slot,
// the macro and the program's place on Allowed Programs away again at its
// end, with Automation off. args.keep leaves Automation on and the program
// connected, for a run of devices-test.js on its device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var DEVICE = "PadForge Pad", VALUE = "padforge_value";
    var copied = [], madeSlot = false, macro = null, pad = null;

    // The page's copy goes to a list in place of this computer's clipboard.
    var plainExec = document.execCommand;
    document.execCommand = function (command) {
        if (String(command).toLowerCase() !== "copy") return plainExec.apply(document, arguments);
        var sel = document.getSelection(), held = document.activeElement;
        copied.push(held && typeof held.value === "string" && held.selectionStart !== held.selectionEnd
            ? held.value.slice(held.selectionStart, held.selectionEnd) : String(sel));
        return true;
    };
    if (navigator.clipboard) {
        try {
            Object.defineProperty(navigator.clipboard, "writeText", {
                configurable: true, value: function (t) { copied.push(String(t)); return Promise.resolve(); }
            });
        } catch (e) { out.notes.push("the clipboard's own call stays in place"); }
    }

    function q(sel, at) { return (at || document).querySelector(sel); }
    function qa(sel, at) { return Array.prototype.slice.call((at || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function text(el) { return el ? el.textContent : null; }
    function items(v) { return Array.isArray(v) ? v : []; }
    function need(ok, what) { if (!ok) throw new Error(what); }
    function vm() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    async function fresh(obj, prop) { return (await B.fresh()).get(obj.$id, prop); }
    async function holds(obj, prop, value, what) {
        await B.waitFor(function () { return obj[prop] === value; }, 10000, what);
        var read = await fresh(obj, prop);
        need(read === value, what + ": a fresh connection reads " + JSON.stringify(read));
    }
    function automationShows() {
        return location.hash === "#/extras" && shows(q('#page-extras .ex-extra-page[data-key="Automation"]'));
    }

    async function home() {
        B.step("Home");
        location.hash = "#/home";
        if (!items(M.root().Pads).length) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return items(M.root().Pads).length === 1; }, 15000, "slot 1");
            madeSlot = true;
        }
        var tile = await B.waitFor(function () { var t = q('#page-home .home-extra-tile[data-key="Automation"]'); return shows(t) && t; }, 20000, "Automation's tile on Home");
        await B.waitFor(function () { return text(q(".home-extra-status", tile)) === vm().AutomationStatus; }, 6000, "the tile's line");
        out.notes.push("Home's tile reads: " + text(tile).replace(/\s+/g, " "));
        B.click(q(".home-extra-open", tile), "the tile's face");
        await B.waitFor(automationShows, 8000, "Automation's page");
        out.records.push({ file: "Views/HomePage.xaml", line: 1537, check: "Automation's tile stands in Extras in Use while it is on, says its status, and opens its page" });
    }

    async function question() {
        B.step("the program's question");
        location.hash = "#/home";
        await B.waitFor(function () { return items(vm().AutomationRequests).length === 1 && shows(q(".request-card")); }, args.waitMs || 60000, "the program's question");
        out.notes.push("it asks: " + vm().AutomationRequests[0].Title + " / " + items(vm().AutomationRequests[0].Detail).join(" | "));
        B.click(qa(".request-button", q(".request-card"))[1], "Allow on the card");
        await B.waitFor(function () { return items(vm().AutomationRequests).length === 0 && !shows(q(".request-card")); }, 8000, "the card to go");
    }

    async function details() {
        B.step("Devices");
        location.hash = "#/devices";
        var devices = M.root().Devices;
        var row = await B.waitFor(function () { return items(devices.Devices).filter(function (d) { return d && d.IsOnline === true && d.ProductName === DEVICE; })[0]; }, 20000, "the program's device");
        out.notes.push("the device: type " + row.DeviceType + ", capabilities " + row.CapabilitiesSummary + ", names for scripts " + row.ScriptControlNames);
        if (devices.SelectedDevice !== row) M.invoke(devices, "SetPicked", [row]);
        await B.waitFor(function () { return devices.SelectedDevice === row; }, 8000, "the pick");
        var fold = await B.waitFor(function () { var f = q("#page-devices .dv-details > .fold-card"); return shows(f) && f; }, 8000, "the Details card");
        if (!fold.classList.contains("expanded")) {
            B.click(q(".fold-line > .fold-head", fold), "Details");
            await B.waitFor(function () { return fold.classList.contains("expanded"); }, 3000, "Details to open");
            await B.sleep(400);
        }
        var line = q(".dv-detail-script", fold);
        await B.waitFor(function () { return shows(line) && row.ScriptId && text(q(".dv-detail-value", line).firstChild) === row.ScriptId; }, 6000, "the Script ID");
        need(text(q(".dv-detail-key", line)) === "Script ID", "the row's key reads " + text(q(".dv-detail-key", line)));
        need(await fresh(row, "ScriptId") === row.ScriptId, "a fresh connection reads another Script ID");
        copied = [];
        B.click(q("button", line), "Script ID's Copy");
        await B.waitFor(function () { return copied.length > 0; }, 6000, "the copy");
        need(copied[0] === row.ScriptId, "Copy put other text on the clipboard");
        await B.waitFor(function () { return row.ScriptIdNote && text(q(".dv-script-note", line)) === row.ScriptIdNote; }, 4000, "Copy's note");
        out.notes.push("Copy leaves the note: " + row.ScriptIdNote);
        out.records.push({ file: "Views/DevicesPage.xaml", line: 2986, check: "Script ID's Copy puts the device's ScriptId, read on a fresh connection too, on the page's clipboard and leaves its note" });
    }

    async function macros() {
        B.step("a macro variable");
        pad = items(M.root().Pads)[0];
        location.hash = "#/pad/" + (pad.PadIndex + 1);
        var strip = await B.waitFor(function () { var b = qa(".section-strip-button")[5]; return shows(b) && b; }, 15000, "the section strip");
        B.click(strip, "Macros & Menus");
        var part = await B.waitFor(function () { var p = q(".macros-list-switch"); return shows(p) && p; }, 6000, "the macros' part");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part");
        var before = items(pad.Macros).length;
        B.click(await B.waitFor(function () { var b = q(".macros-list-add"); return shows(b) && b; }, 6000, "New Macro"), "New Macro");
        macro = await B.waitFor(function () { return items(pad.Macros).length === before + 1 && pad.SelectedMacro; }, 8000, "the macro");
        M.set(macro, "TriggerMode", "CustomExpression");
        await B.waitFor(function () { return macro.IsCustomExpressionMode === true && shows(q(".macros-add-var")); }, 8000, "Custom Expression");
        var had = items(macro.TriggerExpressionVariables).length;
        B.click(q(".macros-add-var"), "Add Variable");
        var v = await B.waitFor(function () { var l = items(macro.TriggerExpressionVariables); return l.length === had + 1 && l[had]; }, 6000, "the variable");
        function row() { return qa(".macros-var")[had]; }
        await B.waitFor(function () { return shows(row()); }, 4000, "the variable's row");
        await B.comboPick(q(".macros-var-pick select, select.macros-var-pick", row()), function (o) { return o.textContent === "Script Value"; }, "the variable's source");
        await holds(v, "Source", "ScriptValue", "the source");

        // The names programs have set, then one typed, then the reset.
        await B.waitFor(function () { return items(M.root().ScriptValueNames).indexOf(VALUE) >= 0; }, 8000, "the program's value among the names");
        function box() { return qa(".macros-var-part", row()).filter(shows).map(function (p) { return q("input", p); })[0]; }
        var input = await B.waitFor(function () { var b = box(); return b && b.boxCombo && b; }, 5000, "the name's box");
        var picked = await B.editComboPick(input, items(M.root().ScriptValueNames).indexOf(VALUE), "the name");
        need(picked === VALUE, "the list's item reads " + picked);
        await holds(v, "ScriptValue", VALUE, "the name picked");
        input = box();
        await B.editComboType(input, "padforge_typed", "the name");
        await holds(v, "ScriptValue", "padforge_typed", "the name typed");
        out.records.push({ line: 14150, check: "Script Value takes a name picked from the values programs have set and one typed, each read on a fresh connection" });
        var reset = qa(".macros-var-part", row()).filter(shows).map(function (p) { return q(".macros-var-reset", p); })[0];
        B.click(reset, "Script Value's reset");
        await B.waitFor(function () { return v.ScriptValue !== "padforge_typed" && box().value === (v.ScriptValue || ""); }, 6000, "the reset");
        var left = await fresh(v, "ScriptValue");
        need(!left, "a fresh connection reads the name " + JSON.stringify(left) + " after the reset");
        out.records.push({ line: 14156, check: "Script Value's reset empties the name, read on a fresh connection" });
    }

    async function profiles() {
        B.step("Profiles");
        location.hash = "#/profiles";
        var line = await B.waitFor(function () { var l = q(".pr-ext-line"); return shows(l) && l; }, 15000, "External Control");
        await B.waitFor(function () { return text(line) && text(line) === vm().AutomationAllowsLine; }, 4000, "what programs may do");
        out.notes.push("External Control reads: " + text(line));
        out.records.push({ file: "Views/ProfilesPage.xaml", line: 844, check: "External Control says what programs may do now, as the box says it" });
        B.click(q(".pr-ext-open"), "Open Automation");
        await B.waitFor(automationShows, 8000, "Automation's page");
        out.records.push({ file: "Views/ProfilesPage.xaml", line: 848, check: "Open Automation shows Automation's page among the extras" });
    }

    async function tidy() {
        if (macro && pad) {
            M.set(pad, "SelectedMacro", macro);
            await B.sleep(500);
            M.invoke(pad, "RemoveMacroCommand");
            await B.sleep(500);
        }
        if (args.keep) return;
        items(vm().AllowedPrograms).forEach(function (p) { M.invoke(p, "RemoveCommand"); });
        M.set(vm(), "AutomationLevelIndex", 0);
        M.set(vm(), "EnableAutomation", false);
        await B.sleep(500);
        if (madeSlot) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: items(M.root().Pads)[0].PadIndex });
        await B.sleep(500);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { return vm() && vm().$id !== undefined && items(M.root().Pads); }, 25000, "the box's Dashboard");
        need(vm().EnableAutomation === false && items(vm().AllowedPrograms).length === 0, "the run starts with Automation on or a program allowed");
        M.set(vm(), "AutomationLevelIndex", 2);
        M.set(vm(), "EnableAutomation", true);
        await B.waitFor(function () { return vm().IsAutomationRunning === true && vm().AutomationLevelIndex === 2; }, 15000, "Automation to run");
        await home();
        await question();
        await details();
        await macros();
        await profiles();
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        document.execCommand = plainExec;
        try { await tidy(); } catch (e) { out.notes.push("tidying up: " + String(e && e.message || e)); }
    }
    return out;
})()
