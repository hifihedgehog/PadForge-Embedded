// Reads Import Profile's note for a reWASD file whose virtual pad goes to
// an external device (RewasdTranslator.cs 345-348), which PadForge words
// as Import_Tr_RemoteTarget (Strings.resx 6591 at ab78779f0), on a box whose page is in
// English. The run drops one such file on the Profiles page's cards, as
// profile-import.js drops its DS4Windows file, reads the reasons under
// Needs a Look (ImportConfigDialog.xaml 65-86) and presses Cancel, so
// nothing is imported. The file is PadForge's own test file for the flag
// (RewasdImportTests.cs 30-31, 2291-2294 and 2302) with the flag alone.
//
// The note must carry the box's words (model/PlatformWords.cs), and no
// reason may call the box this PC, another PC or the
// other PC. The notes quote the reasons, PadForge's words.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ImportConfigDialog.xaml");
    var NAME = "page-check remote", FILE = NAME + ".rewasd";
    var TEXT = '{"schemaVersion":"3.0","config":{"appName":"x"},"devices":{"hardware":'
        + '[{"id":1,"name":"gamepad","convertToVirtual":true},{"id":11,"name":"keyboard"},{"id":23,"name":"mouse"}]'
        + ',"virtual":{"gamepads":[{"id":1,"type":"ds4","external":true}]}},"shifts":[],"masks":[],"mappings":[]}';
    var BOX = "reWASD sent this controller to another device through an adapter. PadForge plays it on this device, "
        + "and Remote Link sends it to another device running PadForge.";
    var R = String.fromCharCode(0x2019), NAMED = /\b(this|another|other)\s+PC\b/i;
    var opened = false;

    function callsPc(t) { return NAMED.test(t) || t.indexOf("PC" + R + "s") >= 0 || t.indexOf("PC's") >= 0; }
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
        var naming = details.filter(callsPc).length;
        out.notes.push("the note carries the box's words: " + carries);
        out.notes.push("reasons calling the box a PC: " + naming);

        B.step("Cancel");
        B.click(footButton("Cancel"), "Cancel");
        await B.waitFor(function () { return !document.querySelector(".pr-dialog"); }, 8000, "Import Profile to close");
        opened = false;
        await B.sleep(1000);
        var left = await held();
        out.notes.push("profiles under the test's name after Cancel: " + left);
        if (left) throw new Error("Cancel imported the profile");
        if (!carries || naming) throw new Error("the note does not read as the box words it");
        out.records.push({ line: 65, check: "a reWASD file whose pad goes to an external device opens Import Profile with the box's words for Import_Tr_RemoteTarget under Needs a Look, no reason calls the box a PC, and Cancel imports nothing" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (opened) { try { B.click(footButton("Cancel"), "Cancel"); await B.sleep(1000); } catch (e1) { } }
    }
    return out;
})()
