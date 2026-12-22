// Clicks the action list of a shortcut on the Profiles page's Shortcuts card
// (pages/profiles.js, shortcutRow, Views/ProfilesPage.xaml 693-706) on a
// box. Run it on the Profiles page (--route '#/profiles'). The run adds one
// shortcut through Add Shortcut, gives it no buttons, so it never fires, and
// deletes it at the end. What it checks:
// - The list offers PadForge's actions in their order and leaves out Show or
//   Hide PadForge, as the box has no window to hide. The
//   box still sends that one (ProfileShortcutViewModel.cs 110-117).
// - A pick of each other action writes SwitchMode, read on a fresh
//   connection, and the box of the list shows it. The profile's list
//   (708-718) shows for Specific Profile alone.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ProfilesPage.xaml");
    var made = null;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        next: "Next Profile", // 315
        previous: "Previous Profile", // 316
        specific: "Specific Profile", // 317
        window: "Show or Hide PadForge", // 318
        outputs: "Turn Virtual Controllers On or Off", // 319
        mode: "Mode", // 2687
        profile: "Profile" // 5796
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shortcuts() { var s = settings(); return list(s && s.ProfileShortcuts); }
    function rows() { return document.querySelectorAll(".pr-sc-row"); }
    function row() { var all = rows(); return all[all.length - 1] || null; }
    function picker(label) { return row().querySelector('select[aria-label="' + label + '"]'); }
    async function reads(mode, words, what) {
        await B.waitFor(function () { return made.SwitchMode === mode && B.comboShows(picker(W.mode)) === words; }, 4000, what);
        var f = await B.fresh();
        if (f.get(made.$id, "SwitchMode") !== mode) throw new Error(what + ": a fresh connection reads another action");
        var hidden = picker(W.profile).closest(".pr-sc-part").hidden;
        if (hidden !== (mode !== "Specific")) throw new Error(what + ": the profile's list is " + (hidden ? "hidden" : "shown"));
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 100000);
        var add = await B.waitFor(function () { var s = settings(); return s && Array.isArray(s.ProfileShortcuts) && document.querySelector(".pr-sc-add"); }, 20000, "Add Shortcut");
        var before = shortcuts().slice(), drawn = rows().length;

        B.step("a new shortcut");
        B.click(add, "Add Shortcut");
        made = await B.waitFor(function () { return shortcuts().filter(function (x) { return before.indexOf(x) < 0; })[0]; }, 5000, "the new shortcut");
        await B.waitFor(function () { return rows().length === drawn + 1 && picker(W.mode) && picker(W.mode).boxCombo; }, 5000, "the new shortcut's row");
        await reads("Next", W.next, "the new shortcut's action");

        B.step("the list");
        var sent = list(made.SwitchModes).map(function (m) { return m.DisplayName; }).join("|");
        if (sent !== [W.next, W.previous, W.specific, W.window, W.outputs].join("|")) throw new Error("the box sends the actions " + sent);
        var offered = Array.prototype.map.call(picker(W.mode).options, function (o) { return o.textContent; }).join("|");
        if (offered !== [W.next, W.previous, W.specific, W.outputs].join("|")) throw new Error("the list offers " + offered);

        B.step("the picks");
        var picks = [["Specific", W.specific], ["ToggleVCsDisabled", W.outputs], ["Previous", W.previous], ["Next", W.next]];
        for (var i = 0; i < picks.length; i++) {
            await B.comboPick(picker(W.mode), function (o) { return o.textContent === picks[i][1]; }, "the action list");
            await reads(picks[i][0], picks[i][1], picks[i][1]);
        }
        out.records.push({ line: 693, check: "the action list offers Next Profile, Previous Profile, Specific Profile and Turn Virtual Controllers On or Off, "
            + "without Show or Hide PadForge, which the box sends and the page leaves out. A pick of each writes SwitchMode, read on a fresh connection, "
            + "the box shows it, and the profile's list shows for Specific Profile alone" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (made && shortcuts().indexOf(made) >= 0) {
                var del = row().querySelector(".pr-sc-delete");
                B.click(del, "the test shortcut's Delete");
                await B.waitFor(function () { return shortcuts().indexOf(made) < 0; }, 5000, "the test shortcut's removal");
            }
            out.notes.push("clean-up: the box lists " + shortcuts().length + " shortcuts, " + (typeof before === "undefined" ? 0 : before.length) + " at the start");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
