// Reads Import Profile's lines for what a reWASD file keeps from Windows:
// an unmapped key, unmapped mouse movement and a hidden controller
// (RewasdTranslator.cs 303-306 and 1205-1217). PadForge marks each as partly
// carried over and names a switch for a PC. A device plugged into the box
// reaches the computer only through a virtual controller, so the box counts
// the three as carried over (model/ImportNotes.cs), and a key
// the file maps without an unmap keeps its note with the box's words
// (model/PlatformWords.cs). The run drops one such file on the Profiles
// page's cards, as import-remote.js does, reads the lines under Needs a Look
// (ImportConfigDialog.xaml 65-86) and presses Cancel, so nothing is
// imported. The file's parts are PadForge's own tests'
// (RewasdImportTests.cs 33-61, 235, 281-285 and
// UnmappedMouseMovement_TakesABlockTheHookHoldsBack).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ImportConfigDialog.xaml");
    var NAME = "page-check holds", FILE = NAME + ".rewasd";
    // DIK_A (30) presses the pad's A and has no unmap, DIK_B (48) is unmapped.
    var TEXT = JSON.stringify({
        schemaVersion: "3.0", config: { appName: "x" },
        devices: {
            hardware: [{ id: 1, name: "gamepad", convertToVirtual: true, hidePhysicalGamepad: true }, { id: 11, name: "keyboard" }, { id: 23, name: "mouse" }],
            virtual: { gamepads: [{ id: 1, type: "360" }] }
        },
        shifts: [], commands: [], masks: [{ id: 1, set: [{ deviceId: 11, buttonId: 30 }] }],
        mappings: [
            { condition: { mask: { id: 1, activator: { type: "single", mode: "hold_until_release" } } }, macros: [{ gamepad: { id: 1, buttonId: 1 } }] },
            { condition: { hardware: { deviceId: 11, buttonId: 48, description: "DIK_B" } }, hardware: { unmap: true } },
            { condition: { hardware: { deviceId: 23, stick: "mouse", axis: "x" } }, hardware: { unmap: true } }
        ]
    });
    var BOX = "still reaches Windows because the file maps it without an unmap. This device sends only what it is mapped to.";
    // The switches the box does not have, and the sentence on the pointer.
    var ABSENT = ["Consume Mapped Inputs", "Hide from Games", "the pointer still moves"];
    var opened = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function words(n) { return n ? n.textContent : null; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function each(f, v) { return list(deref(f, v)).map(function (x) { return deref(f, x) || {}; }); }
    function importFrame() { return document.querySelector(".pr-dialog.pr-import"); }
    async function held() {
        var f = await B.fresh(), s = settings();
        return each(f, f.get(s.$id, "ProfileItems")).filter(function (p) { return p.Name === NAME; }).length;
    }
    function raise(type, target, dt) {
        var r = target.getBoundingClientRect();
        var e = new DragEvent(type, {
            bubbles: true, cancelable: true, composed: true, dataTransfer: dt,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
        });
        target.dispatchEvent(e);
        return e;
    }
    function footButton(name) {
        var frame = importFrame(), all = frame ? frame.querySelectorAll(".pr-dlg-foot button") : [];
        for (var i = 0; i < all.length; i++) if (words(all[i]) === name) return all[i];
        throw new Error("Import Profile's foot has no " + name);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 120000);
        var S = await B.waitFor(function () { var s = window.BoxStrings; return s && s.words && s; }, 20000, "the box's word script");
        if (String(S.tag).indexOf("en") !== 0) throw new Error("the run reads the box's English words");
        await B.waitFor(function () { return settings() && document.querySelector(".pr-card"); }, 20000, "the Profiles page's cards");
        if (await held()) throw new Error("a test profile is left from an earlier run");

        B.step("the drop");
        var card = B.reachable(document.querySelector(".pr-card"), "a card");
        var dt = new DataTransfer();
        dt.items.add(new File([TEXT], FILE, { type: "application/json" }));
        var enter = raise("dragenter", card, dt), over = raise("dragover", card, dt);
        if (!enter.defaultPrevented || !over.defaultPrevented) throw new Error("the page did not take the file's drag");
        if (!raise("drop", card, dt).defaultPrevented) throw new Error("the page left the drop to the browser");
        var frame = await B.waitFor(function () {
            var f = importFrame();
            return f && words(f.querySelector(".pr-imp-file")) === FILE ? f : null;
        }, 20000, "Import Profile for the file");
        opened = true;
        await B.sleep(500);

        B.step("the reasons");
        var details = Array.prototype.slice.call(frame.querySelectorAll(".pr-imp-look .pr-imp-wait .pr-imp-detail")).map(words);
        out.notes.push(details.length + " bindings need a look");
        details.forEach(function (d) { out.notes.push("  " + d); });
        var carries = details.some(function (d) { return d.indexOf(BOX) >= 0; });
        var naming = details.filter(function (d) { return ABSENT.some(function (a) { return d.indexOf(a) >= 0; }); }).length;
        out.notes.push("the mapped key's note carries the box's words: " + carries);
        out.notes.push("lines naming a switch the box lacks: " + naming);

        B.step("Cancel");
        B.click(footButton("Cancel"), "Cancel");
        await B.waitFor(function () { return !document.querySelector(".pr-dialog"); }, 8000, "Import Profile to close");
        opened = false;
        await B.sleep(1000);
        var left = await held();
        out.notes.push("profiles under the test's name after Cancel: " + left);
        if (left) throw new Error("Cancel imported the profile");
        if (!carries || naming || details.length !== 1) throw new Error("the lines do not read as the box words them");
        out.records.push({ line: 65, check: "a reWASD file that unmaps a key and mouse movement and hides its controller opens Import Profile with those three carried over, one line under Needs a Look for the key mapped without an unmap, in the box's words, and Cancel imports nothing" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (opened) { try { B.click(footButton("Cancel"), "Cancel"); await B.sleep(1000); } catch (e1) { } }
    }
    return out;
})()
