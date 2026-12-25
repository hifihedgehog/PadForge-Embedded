// Points a mouse at Record of a macro trigger and of a profile shortcut, and
// reads what the page tells the box (pages/pad-kit.js, recordsUnder): on as the
// mouse comes onto the button, off as it leaves. The box leaves a linked PC's
// click on Stop out of the recording by it (model/RowsButton.cs). A finger on
// the button says nothing. Needs a controller, and makes and removes a macro
// and a shortcut of its own.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/PadPage.xaml"), said = [], invoke = M.invoke, made = null, line = null, focused = false;
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function middle(el) { var r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
    async function points(button, what) {
        B.reachable(button, what);
        said.length = 0;
        var at = middle(button);
        await B.mouse("mouseMoved", at[0], at[1], 0);
        await B.waitFor(function () { return said.length === 1; }, 3000, what + ": the page's word as the mouse comes");
        await B.mouse("mouseMoved", at[0] + 1, at[1], 0);
        await B.mouse("mouseMoved", 3, 3, 0);
        await B.waitFor(function () { return said.length === 2; }, 3000, what + ": the page's word as the mouse leaves");
        if (said[0] !== true || said[1] !== false) throw new Error(what + ": said " + JSON.stringify(said));
        button.dispatchEvent(new PointerEvent("pointerenter", { pointerType: "touch" }));
        button.dispatchEvent(new PointerEvent("pointerleave", { pointerType: "touch" }));
        if (said.length !== 2) throw new Error(what + ": a finger says something too");
        out.records.push({ line: what, check: "on, then off, and nothing for a finger" });
    }
    try {
        B.deadline(120000);
        M.invoke = function (obj, command, arg) {
            if (command === "RowsButtonPointed") said.push(arg && arg.on);
            return invoke.apply(M, arguments);
        };
        await B.waitFor(function () { return S.navItems && S.navItems().length > 0; }, 15000, "a controller");
        var pi = S.navItems()[0].PadIndex;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        await B.section(pi, "Macros & Menus");
        var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 8000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");
        var before = S.padOf(pi).Macros.length;
        B.click(await B.waitFor(function () { var b = document.querySelector(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
        made = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p.Macros.length === before + 1 && p.SelectedMacro && typeof p.SelectedMacro === "object" && p;
        }, 8000, "the new macro");
        await points(await B.waitFor(function () { var b = document.querySelector("#pad-section-host .macros-record"); return shown(b) && b; }, 5000, "the macro's Record"), "the macro's Record");

        location.hash = "#/profiles";
        var add = await B.waitFor(function () { var b = document.querySelector(".pr-sc-add"); return shown(b) && b; }, 8000, "New Shortcut");
        var had = document.querySelectorAll(".pr-sc-row").length;
        B.click(add, "New Shortcut");
        line = await B.waitFor(function () { var l = document.querySelectorAll(".pr-sc-row"); return l.length === had + 1 && l[l.length - 1]; }, 8000, "the new shortcut's line");
        line.scrollIntoView({ block: "center" });
        await B.sleep(300);
        await points(line.querySelector(".pr-sc-record"), "the shortcut's Record");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        M.invoke = invoke;
        try {
            if (line) B.click(line.querySelector(".pr-sc-delete"), "the test shortcut's Delete");
            if (made && made.SelectedMacro) M.invoke(made, "RemoveMacroCommand");
            await B.sleep(300);
        } catch (e) { out.left = String(e); }
        if (focused) await B.focusPage(false);
    }
    return out;
})()
