// Imports a DSX profile whose left stick presses keys of its own. DSX names
// a key as WPF does, and PadForge turns the name into Windows' key code with
// WPF's KeyInterop (DsxTranslator.cs, KeyFromName), which the box stands in
// for. The run drops such a file on the Profiles page's cards, as
// import-holds.js does, reads in Import Profile (ImportConfigDialog.xaml)
// that each of the four keys is carried over and none is skipped, presses
// Import, reads the profile on a fresh connection and deletes it again. The
// code each name becomes shows on no line, so CoreCheck --imports holds that
// part. The file is in the shape PadForge's own test writes one
// (DsxImportTests.cs, CustomKeys_ReadAsWindowsKeyNames).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ImportConfigDialog.xaml");
    var NAME = "page-check dsx keys", FILE = NAME + ".dsx";
    function hot(modifier, key) { return { KeyboardMappingType: "HOTKEY", ModifierKey: modifier, HotKey: key }; }
    var TEXT = JSON.stringify({
        profile_type: "CONTROLLER", name: NAME,
        controller_general: { ActiveVirtualDevice: "XBOX_360" },
        controller_sticks: {
            ls_mode_updated: "STICK_TO_WASD", ls_stick_to_wasd_control_scheme: "CUSTOM",
            left_stick_to_keyboard_custom_up_direction: hot("Shift", "F"),
            left_stick_to_keyboard_custom_down_direction: hot("None", "Prior"),
            left_stick_to_keyboard_custom_left_direction: hot("None", "OemComma"),
            left_stick_to_keyboard_custom_right_direction: hot("None", "VolumeUp")
        }
    });
    // Each direction's line, with the key as the file names it (CustomKey).
    var WANT = { "Left stick up": "Shift + F", "Left stick down": "None + Prior", "Left stick left": "None + OemComma", "Left stick right": "None + VolumeUp" };
    var opened = false, imported = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function words(n) { return n ? n.textContent : null; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function each(f, v) { return list(deref(f, v)).map(function (x) { return deref(f, x) || {}; }); }
    function importFrame() { return document.querySelector(".pr-dialog.pr-import"); }
    function named() { var s = settings(); return list(s && s.ProfileItems).filter(function (p) { return p && p.Name === NAME; }); }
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
    function buttonIn(sel, name, what) {
        var all = document.querySelectorAll(sel);
        for (var i = 0; i < all.length; i++) if (words(all[i]) === name) return all[i];
        throw new Error("no " + name + " in " + what);
    }
    function footButton(name) { return buttonIn(".pr-dialog.pr-import .pr-dlg-foot button", name, "Import Profile"); }
    async function remove() {
        var card = await B.waitFor(function () {
            return Array.prototype.slice.call(document.querySelectorAll(".pr-card")).filter(function (c) { return words(c.querySelector(".pr-name")) === NAME; })[0];
        }, 8000, "the test profile's card");
        var more = card.querySelector(".pr-more");
        B.reachable(more, "the card's More");
        more.focus();
        B.click(more, "the card's More");
        var entry = await B.waitFor(function () {
            return Array.prototype.slice.call(document.querySelectorAll(".pr-menu-popup .pr-menu-item")).filter(function (i) {
                var panel = i.closest(".pr-menu");
                return words(i) === "Delete" && panel && panel.getAnimations().length === 0;
            })[0];
        }, 3000, "the menu's Delete");
        B.click(entry, "the menu's Delete");
        await B.waitFor(function () { return document.querySelector(".cf-dialog .pr-dlg-foot button"); }, 3000, "the confirm");
        B.click(buttonIn(".cf-dialog .pr-dlg-foot button", "Delete", "the confirm"), "the confirm's Delete");
        await B.waitFor(function () { return named().length === 0; }, 8000, "the test profile's removal");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { return settings() && document.querySelector(".pr-card"); }, 20000, "the Profiles page's cards");
        if (await held()) throw new Error("a test profile is left from an earlier run");

        B.step("the drop");
        var card = B.reachable(document.querySelector(".pr-card"), "a card");
        var dt = new DataTransfer();
        dt.items.add(new File([TEXT], FILE, { type: "application/json" }));
        raise("dragenter", card, dt);
        raise("dragover", card, dt);
        if (!raise("drop", card, dt).defaultPrevented) throw new Error("the page left the drop to the browser");
        var frame = await B.waitFor(function () {
            var f = importFrame();
            return f && words(f.querySelector(".pr-imp-file")) === FILE ? f : null;
        }, 20000, "Import Profile for the file");
        opened = true;
        await B.sleep(500);

        B.step("the keys");
        var lines = {};
        Array.prototype.slice.call(frame.querySelectorAll(".pr-imp-look .pr-imp-wait")).forEach(function (row) {
            var asides = row.querySelectorAll(".pr-imp-aside");
            lines[words(row.querySelector(".pr-imp-source"))] = words(asides[asides.length - 1]);
        });
        Object.keys(WANT).forEach(function (from) {
            if (lines[from] !== WANT[from]) throw new Error(from + " reads " + lines[from] + ", not " + WANT[from]);
        });
        var counts = Array.prototype.slice.call(frame.querySelectorAll(".pr-imp-tile .pr-imp-num")).map(words);
        if (counts[2] !== "0") throw new Error("the dialog counts " + counts[2] + " skipped, and a key the box does not know is one");
        out.notes.push("four keys carried over, " + counts.join(", ") + " clean, partial and skipped");

        B.step("Import");
        B.click(footButton("Import"), "Import");
        opened = false;
        imported = true;
        await B.waitFor(function () { return !document.querySelector(".pr-dialog") && named().length === 1; }, 15000, "the imported profile");
        if (await held() !== 1) throw new Error("a fresh connection does not read the imported profile once");
        out.records.push({ line: 25, check: "a DSX file whose stick presses keys of its own opens Import Profile with each key carried over and none skipped: a letter with Shift, Page Up by its older name, a comma and a media key. Import adds the profile" });
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        B.deadline(60000);
        if (opened) { try { B.click(footButton("Cancel"), "Cancel"); await B.sleep(1000); } catch (e1) { } }
        if (imported) {
            try { await remove(); out.notes.push("the test profile was deleted, and a fresh connection reads " + (await held())); }
            catch (e2) { out.ok = false; out.error = (out.error ? out.error + ". " : "") + "the clean-up: " + (e2 && e2.message || e2); }
        }
    }
    return out;
})()
