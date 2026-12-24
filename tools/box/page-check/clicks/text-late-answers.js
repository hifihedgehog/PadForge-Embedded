// Types into the boxes that send their text as it is typed while the box
// answers late, and checks that the text stands until the answers come. A
// busy box can take longer than a control's wait of 400 ms (pages/pad-kit.js,
// settle). The boxes: a macro's name (pages/pad-macros.js, nameBox), a step's
// text (pages/pad-macro-actions.js, liveText), the row box of the SDL Mapping
// dialog (pages/devices-sdl.js, liveBox) and a gesture's name in its recorder
// (pages/pad-recorder.js, nameRow).
//
// Each set of those members is answered here, late and in order, as the box
// answers it, and does not reach the box. The two dialogs are objects the run
// puts into the page's model, since the box opens the real ones only for a
// controller. The run makes slot 1 with a macro on it and deletes the slot at
// the end. Run it where the box lists no controller.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var LATE = 700, startHash = location.hash, ownSet = M.set, madeSlot = false, padId = null, planted = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(e) { return !!e && e.getClientRects().length > 0; }
    function q(sel) { return document.querySelector(sel); }
    function change(id, prop, value) { M.receive({ op: "change", id: id, prop: prop, value: value }); }
    function pad() { return list(M.root().Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }

    // The box a selector finds, once it has stood for 800 ms: a slot just made
    // has its page drawn again as its parts arrive.
    async function rest(sel, what) {
        var found = null, since = 0;
        await B.waitFor(function () {
            var e = q(sel);
            if (e !== found) { found = e; since = Date.now(); }
            return shown(e) && Date.now() - since > 800;
        }, 10000, what);
        return found;
    }

    // A text typed over what the box holds, a letter each 60 ms, with every
    // answer LATE after its set. The box's text is read all the while. A
    // letter typed into the middle after that shows that the caret stood.
    async function typed(input, obj, prop, what, file, line) {
        B.reachable(input, what);
        var id = obj.$id, asked = 0, answers = 0, wrong = [], text = "";
        M.set = function (o, p, v) {
            if (!o || o.$id !== id || p !== prop) return ownSet.apply(this, arguments);
            asked++;
            setTimeout(function () { answers++; change(id, prop, v); }, LATE);
        };
        try {
            input.focus();
            input.select();
            var watch = setInterval(function () {
                if (text && input.value !== text) wrong.push(input.value);
            }, 10);
            for (var i = 0; i < 9; i++) {
                text = "Late text".slice(0, i + 1);
                input.value = text;
                input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text[i] }));
                await B.sleep(60);
            }
            input.setSelectionRange(4, 4);
            await B.waitFor(function () { return answers === asked; }, 5000, what + "'s answers");
            await B.sleep(500);
            clearInterval(watch);
            if (asked !== 9) throw new Error(what + " sent " + asked + " texts, not 9");
            if (wrong.length) throw new Error(what + " showed another text than the one typed: " + JSON.stringify(wrong.filter(function (t, n) { return wrong.indexOf(t) === n; })));
            if (input.selectionStart !== 4) throw new Error(what + "'s caret went to " + input.selectionStart);
            // A text nobody here typed still replaces it.
            change(id, prop, "From elsewhere");
            if (input.value !== "From elsewhere") throw new Error(what + " kept its text over a new one from the box");
            // A set the box drops: the held value shows again after the wait.
            M.set = function (o, p) { if (!o || o.$id !== id || p !== prop) return ownSet.apply(this, arguments); };
            input.value = "Dropped";
            input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: "d" }));
            await B.waitFor(function () { return input.value === "From elsewhere"; }, 6000, what + " to show the held text after a set with no answer");
        } finally {
            M.set = ownSet;
        }
        out.records.push({ file: file, line: line, check: what + " keeps the typed text and the caret while the answers come " + LATE + " ms late, takes a text from elsewhere, and shows the held one after a set with no answer" });
    }

    function plant(owner, member, d) {
        planted.push([owner.$id, member]);
        change(owner.$id, member, d);
    }

    try {
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (list(root.Pads).length) throw new Error("the box lists a controller: run this where it lists none");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        madeSlot = true;
        padId = (await B.waitFor(pad, 10000, "slot 1")).$id;
        location.hash = "#/pad/1";
        B.click(await B.waitFor(function () { var b = document.querySelectorAll(".section-strip-button")[5]; return shown(b) && b; }, 15000, "the section strip"), "Macros & Menus");
        var part = await B.waitFor(function () { var p = q(".macros-list-switch"); return shown(p) && p; }, 5000, "the macros' part switch");
        if (part.getAttribute("aria-checked") !== "true") B.click(part, "the macros' part switch");
        var had = list(M.byId(padId).Macros).length;
        B.click(await B.waitFor(function () { var b = q(".macros-list-add"); return shown(b) && b; }, 5000, "New Macro"), "New Macro");
        var macro = await B.waitFor(function () {
            var p = M.byId(padId), s = p.SelectedMacro;
            return list(p.Macros).length > had && s && list(p.Macros).indexOf(s) === had && s;
        }, 8000, "the new macro");
        await typed(await rest("input.macros-name", "the macro's name box"), macro, "Name", "the macro's name", "Views/PadPage.xaml", 13682);

        B.click(await B.waitFor(function () { var b = q(".macro-actions-add"); return shown(b) && b; }, 8000, "Add Action"), "Add Action");
        var action = await B.waitFor(function () { return list(M.byId(macro.$id).Actions)[0]; }, 8000, "the new step");
        M.set(action, "Type", "TextBlock");
        await typed(await rest(".macro-actions-step.picked textarea.macro-actions-text", "the step's text"), action, "TextContent", "a step's text", "Views/PadPage.xaml", 14343);

        plant(M.byId(padId), "TouchpadRecorder", { $id: 900000001, $type: "TouchpadGestureRecorderDialog", $commands: [], Title: "Recorder", NameBoxText: "", Marks: [] });
        await typed(await rest("input.rc-name", "the recorder's name box"), M.byId(900000001), "NameBoxText", "a gesture's name", "Views/TouchpadGestureRecorderDialog.xaml", 69);
        change(padId, "TouchpadRecorder", null);

        plant(M.root().Devices, "SdlMappingDialog", { $id: 900000002, $type: "SdlMappingDialog", $commands: [], Title: "Rows", RowBoxVisible: true, RowBoxText: "", FindListItems: [] });
        await typed(await rest(".sdl-dialog textarea", "the row box"), M.byId(900000002), "RowBoxText", "the SDL dialog's row box", "Views/SdlMappingDialog.xaml.cs", 153);
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        M.set = ownSet;
        planted.forEach(function (p) { change(p[0], p[1], null); });
        if (madeSlot) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
            await B.waitFor(function () { return !pad(); }, 10000, "the slot's delete").catch(function (e) { out.ok = false; out.error = (out.error || "") + " clean-up: " + e.message; });
            location.hash = startHash;
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
