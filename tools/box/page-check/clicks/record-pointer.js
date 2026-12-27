// What the mouse and the keyboard of the computer a page is open on do while an
// input is recorded (web/shell/recording.js). They are inputs of the box only
// when that computer is a linked PC that shares them, and the box says so
// (model/PageRoot.Recording.cs). This run says it in the box's place, as the
// page hears it, since no PC is linked here.
// - The mouse: the page says whether it is on something a click works, at the
//   start of a recording and at each change, so that the box can leave the
//   click on Stop out of the recording (model/RowsButton.cs). It says nothing
//   while no recording takes the mouse, and nothing of a finger.
// - The keyboard: Space, Enter and Escape click nothing where a key is
//   recorded, and the key that ended the recording does not either
//   (Common/RecordedKeys.cs). At any other time they click as ever. The keys
//   are the browser's own.
// - The Record of a macro and of a shortcut is marked for the keys, and so is
//   the window of a layer. The tests that click the other Record buttons look
//   for the mark of theirs.
// Needs a controller, and makes and removes a macro and a shortcut of its own.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/PadPage.xaml"), said = [], ran = 0, invoke = M.invoke, made = null, line = null, focused = false, empty = null;
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function check(what, ok, saw) {
        if (!ok) throw new Error("not so: " + what + (saw === undefined ? "" : " (" + JSON.stringify(saw) + ")"));
        out.records.push({ line: "recording", check: what });
    }
    // As the box says it (data/model.js, receive).
    function box(prop, value) { M.receive({ op: "change", id: M.root().$id, prop: prop, value: value }); }
    async function mouse(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect();
        await B.mouse("mouseMoved", r.left + r.width / 2, r.top + r.height / 2, 0);
    }
    async function says(want, what) {
        try { await B.waitFor(function () { return said.join() === want.join(); }, 1500); } catch (e) { }
        // Nothing more follows.
        await B.sleep(200);
        check(what, said.join() === want.join(), said);
    }
    function pressed(el, key, more) {
        var e = new KeyboardEvent("keydown", Object.assign({ key: key, code: key === " " ? "Space" : key, bubbles: true, cancelable: true }, more));
        el.dispatchEvent(e);
        return e.defaultPrevented;
    }
    async function strikes(name) { await B.key("down", name); await B.key("up", name); await B.sleep(100); }

    try {
        B.deadline(120000);
        M.invoke = function (obj, command, arg) {
            if (command === "RowsButtonPointed") said.push(arg && arg.on);
            // Counted, and kept from the box: this run records nothing.
            if (command === "RecordTriggerCommand") { ran++; return true; }
            return invoke.apply(M, arguments);
        };
        await B.waitFor(function () { return S.navItems && S.navItems().length > 0; }, 15000, "a controller");
        check("the box says that nothing records", M.root().RecordsClicks === false && M.root().RecordsKeys === false);
        var pi = S.navItems()[0].PadIndex;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);

        // -- The mouse --
        B.step("the mouse");
        await B.section(pi, "Macros & Menus");
        var part = await B.waitFor(function () { var p = document.querySelector(".macros-list-switch"); return shown(p) && p; }, 8000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");
        var before = S.padOf(pi).Macros.length;
        B.click(await B.waitFor(function () { var b = document.querySelector(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
        made = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p.Macros.length === before + 1 && p.SelectedMacro && typeof p.SelectedMacro === "object" && p;
        }, 8000, "the new macro");
        var record = await B.waitFor(function () { var b = document.querySelector("#pad-section-host .macros-record"); return shown(b) && b; }, 5000, "the macro's Record");
        record.scrollIntoView({ block: "center" });
        await B.sleep(300);
        // A place with nothing to click.
        empty = document.createElement("div");
        empty.style.cssText = "position:fixed;left:0;top:0;width:40px;height:40px;z-index:2147483647;cursor:default";
        document.body.appendChild(empty);
        await mouse(record, "Record");
        await mouse(empty, "the empty place");
        await says([], "no word of the mouse while nothing records");
        await mouse(record, "Record");
        box("RecordsClicks", true);
        await says([true], "the page says at once that the mouse is on Record");
        await mouse(empty, "the empty place");
        await says([true, false], "and that it has left it");
        empty.style.cursor = "pointer";
        await says([true, false, true], "a place that turns into one with a hand, under a mouse that rests, is one to click");
        empty.style.cursor = "default";
        await says([true, false, true, false], "and is none again");
        var combo = [].filter.call(document.querySelectorAll("#pad-section-host .ui-combo"), shown)[0];
        await mouse(combo, "a list");
        await mouse(empty, "the empty place");
        await says([true, false, true, false, true, false], "a list is one");
        record.dispatchEvent(new PointerEvent("pointerover", { pointerType: "touch", bubbles: true }));
        await says([true, false, true, false, true, false], "a finger says nothing");
        box("RecordsClicks", false);
        said.length = 0;
        await mouse(record, "Record");
        await mouse(empty, "the empty place");
        await says([], "nothing once the recording is over");
        box("RecordsClicks", true);
        await says([false], "each recording begins with a word of its own");
        box("RecordsClicks", false);

        // -- The keyboard --
        B.step("the keyboard");
        record.focus();
        await strikes("Enter");
        check("Enter clicks Record while nothing records", ran === 1, ran);
        await strikes("Space");
        check("and Space does", ran === 2, ran);
        box("RecordsKeys", true);
        await strikes("Enter");
        await strikes("Space");
        await strikes("Escape");
        check("neither clicks it while a key is recorded", ran === 2, ran);
        check("and neither goes on in the page, nor does Escape", pressed(record, " ") && pressed(record, "Enter") && pressed(record, "Escape"));
        check("any other key does", !pressed(record, "Tab") && !pressed(record, "a"));
        check("a key on the page itself is an input too", pressed(document.body, " "));
        check("Enter on another button is not", !pressed(document.querySelector(".macros-list-add"), "Enter"));
        // The key that ended the recording comes after the box's word for it.
        var late = new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true });
        await B.sleep(30);
        box("RecordsKeys", false);
        record.dispatchEvent(late);
        check("the key that ended the recording clicks nothing", late.defaultPrevented);
        check("nor do its repeats", pressed(record, "Enter", { repeat: true }) && window.BoxRecording.isInput(new KeyboardEvent("keydown", { key: "Escape", repeat: true })));
        await B.sleep(30);
        check("the next press is none", !pressed(record, "Enter") && !window.BoxRecording.isInput(new KeyboardEvent("keydown", { key: "Escape" })));
        await strikes("Enter");
        await strikes("Space");
        check("and clicks Record again", ran === 4, ran);

        // -- A layer's window --
        B.step("a layer's window");
        await B.section(pi, "Mappings");
        B.click(await B.waitFor(function () {
            return [].filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) { return b.textContent === "List" && shown(b); })[0];
        }, 8000, "the Mappings card's List"), "the Mappings card's List");
        B.click(await B.waitFor(function () { var b = document.querySelector(".pm-addlayer"); return shown(b) && !b.disabled && b; }, 8000, "Add Layer"), "Add Layer");
        var frame = await B.waitFor(function () { var d = document.querySelector(".sh-dialog"); return shown(d) && shown(d.querySelector("input")) && d; }, 8000, "the layer's window");
        await B.sleep(300);
        box("RecordsKeys", true);
        frame.querySelector("input").focus();
        await strikes("Escape");
        await B.sleep(700);
        check("Escape leaves a layer's window open while a key is recorded", shown(document.querySelector(".sh-dialog")));
        box("RecordsKeys", false);
        await B.sleep(30);
        await strikes("Escape");
        await B.waitFor(function () { return !document.querySelector(".sh-dialog"); }, 5000, "the window to close");
        check("and closes it at any other time", true);

        // -- A shortcut --
        B.step("a shortcut");
        location.hash = "#/profiles";
        var add = await B.waitFor(function () { var b = document.querySelector(".pr-sc-add"); return shown(b) && b; }, 8000, "New Shortcut");
        var had = document.querySelectorAll(".pr-sc-row").length;
        B.click(add, "New Shortcut");
        line = await B.waitFor(function () { var l = document.querySelectorAll(".pr-sc-row"); return l.length === had + 1 && l[l.length - 1]; }, 8000, "the new shortcut's row");
        check("Record of a profile shortcut is marked for the keys", line.querySelector(".pr-sc-record").hasAttribute("data-records"));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        M.invoke = invoke;
        try {
            box("RecordsKeys", false);
            box("RecordsClicks", false);
            if (empty) empty.remove();
            if (line) B.click(line.querySelector(".pr-sc-delete"), "the test shortcut's Delete");
            if (made && made.SelectedMacro) M.invoke(made, "RemoveMacroCommand");
            await B.sleep(300);
        } catch (e) { out.left = String(e); }
        if (focused) await B.focusPage(false);
    }
    return out;
})()
