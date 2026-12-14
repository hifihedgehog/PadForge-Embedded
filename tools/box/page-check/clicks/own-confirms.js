// Checks three of the confirms the page asks itself, on a box: Remove on a
// device row's X (Views/DevicesPage.xaml 469-475, RemoveDevice_Click,
// DevicesPage.xaml.cs 571-588), Unassign on the X of a device's pill under
// Driven by (Views/PadPage.xaml 2794-2801, UnassignDevice_Click and
// AskToUnassign, PadPage.xaml.cs 2638-2659) and Save Current Setup Here in
// a profile card's More (Views/ProfilesPage.xaml 376-378, OnSaveSetupHere,
// MainWindow.xaml.cs 7133-7155). Each handler calls ConfirmDialog.Show,
// whose action stands in the danger look unless the caller asks for
// another (ConfirmDialog.xaml 22, ConfirmDialog.xaml.cs 56-57). The page
// asks each question itself (BoxDialogWindow.ask, pages/profiles.js
// askConfirm) and calls the box only on the action: RemoveDevice,
// UnassignDeviceRequested or SaveSetupHereCommand.
//
// For each, Escape, Enter while no button holds the keyboard, and Cancel
// send nothing and leave what the box holds, read on a fresh connection.
// The run presses no Remove and no Unassign. Remove forgets a device and
// its settings, and Unassign takes a device off its slot, so both are
// listed as skipped, with no record. Replace runs on a profile the run
// makes through New Profile (OnNewProfile and CreateEmptyProfile,
// MainWindow.xaml.cs 7035-7056), which is neither the default nor in force
// (ShowsSaveHere, SettingsViewModel.cs 2679). The live setup goes into it
// (MainWindow.xaml.cs 7150-7154), and the run deletes it at the end,
// whatever happened before. A new profile holds no slot, so the run
// records Save Current Setup Here only on a box with a slot, where the
// card can show the change.
//
// A press on a button gives it the keyboard (ButtonBase.cs 412-422), so
// the run gives the X or More the focus as the browser does at a press,
// and checks that the keyboard is back on it once the confirm has gone. A
// row's X is transparent until the pointer is on its row
// (DevicesPage.xaml 304-318). A script cannot move the pointer, so the run
// clicks the X where it stands.
//
// The notes and errors name no device, slot or profile but the run's own:
// they give counts and PadForge's words. window.__boxClick holds the run's
// settings: limitMs, its time limit.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var DEVICES = "Views/DevicesPage.xaml", PAD = "Views/PadPage.xaml", PROFILES = "Views/ProfilesPage.xaml";
    var out = B.result(PROFILES);
    var LQ = String.fromCharCode(0x201C), RQ = String.fromCharCode(0x201D), APOS = String.fromCharCode(0x2019);
    // PadForge's words (Strings.resx): Common_Cancel 63, Common_Delete 64,
    // Common_Remove 66, Status_ProfileSetupSaved_Format 280,
    // Devices_RemoveConfirmTitle 1850, Devices_RemoveConfirm_Format 1851,
    // Profiles_SaveHere 3583, Profiles_SaveHereConfirm_Format 3595 to the
    // end of its first sentence, which is what the page shows
    // (pages/profiles.js confirmSaveHere), Profiles_SaveHereConfirm_Action
    // 3596, Pad_UnassignConfirmTitle 7266, Pad_UnassignConfirm_Format 7267
    // and Common_Unassign 7269.
    var CANCEL = "Cancel", DELETE = "Delete";
    var REMOVE = {
        name: "Remove", title: "Remove Device", action: "Remove", command: "RemoveDevice",
        line: "{0} will be removed from the device list and its saved settings forgotten."
    };
    var UNASSIGN = {
        name: "Unassign", title: "Unassign Device", action: "Unassign", command: "UnassignDeviceRequested",
        line: "{0} will stop driving {1}, and its inputs will be taken out of this controller" + APOS + "s mappings."
    };
    var SAVE_HERE = {
        name: "Save Current Setup Here", title: "Save Current Setup Here", action: "Replace", command: "SaveSetupHereCommand",
        line: "Replace the setup saved in " + LQ + "{0}" + RQ + " with the current one?"
    };
    var SAVED = "Profile " + LQ + "{0}" + RQ + " now holds the current setup.";
    var NAME = "page-check save here";
    var startHash = location.hash, base = -1, fold = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : ""; }
    function q(sel) { return document.querySelector(sel); }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function format(f) {
        var a = arguments;
        return f.replace(/\{(\d)\}/g, function (all, i) { return a[+i + 1]; });
    }
    function mine(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function theirs(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function where() {
        var a = document.activeElement;
        return !a || a === document.body ? "no control" : (a.className || a.tagName);
    }
    function main() { var r = M.root(); return r && r.Main; }
    function settings() { var m = main(); return m && m.Settings; }
    function named(name) {
        return list(settings() && settings().ProfileItems).map(mine).filter(function (p) { return p && p.Name === name; });
    }
    function cardOf(name) {
        var cards = document.querySelectorAll(".pr-card");
        for (var i = 0; i < cards.length; i++) {
            var n = cards[i].querySelector(".pr-name");
            if (n && n.textContent === name) return cards[i];
        }
        return null;
    }
    function many(n, word) { return n + " " + word + (n === 1 ? "" : "s"); }
    function hasGuid(v) { return typeof v === "string" && /[1-9a-f]/i.test(v); }
    // What a profile's card draws: one picture for each of its controllers
    // (fillStills, pages/profiles.js), shown or held back for room, and
    // No controllers while it has none.
    function drawn(name) {
        var card = cardOf(name);
        return card ? { pictures: card.querySelectorAll(".pr-still").length, none: shown(card.querySelector(".pr-no-slots")) } : null;
    }
    function draws(name, count) {
        var d = drawn(name);
        return !!d && d.pictures === count && d.none === (count === 0);
    }
    function footPress(dlg, words) {
        var all = dlg.querySelectorAll(".pr-dlg-foot button");
        for (var i = 0; i < all.length; i++) {
            if (all[i].textContent === words) {
                all[i].focus();
                B.click(all[i], words);
                return;
            }
        }
        throw new Error("the dialog's foot has no " + words);
    }

    // The confirm on the page with PadForge's words and look: the question
    // as its title, what happens as the line under it, no detail and no X,
    // 560 wide, then Cancel and the action in the danger look, with Cancel
    // holding the keyboard and the page under it turned off. line is the
    // line under the title. A line that differs is reported as differing,
    // since it may hold a device's name.
    async function confirmShown(c, line, what) {
        var d = await B.waitFor(function () { var x = q(".cf-dialog"); return shown(x) && x; }, 3000, "the confirm after " + what);
        var title = d.querySelector(".pr-dlg-title"), sub = d.querySelector(".pr-dlg-subtitle");
        var foot = Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot > button"));
        var cancel = foot[0], act = foot[1];
        if (!title || title.textContent !== c.title) throw new Error("the confirm's title is not " + c.title + " after " + what);
        if (!sub || !shown(sub) || sub.textContent !== line) throw new Error("the line under the confirm's title is not PadForge's after " + what);
        if (shown(d.querySelector(".cf-detail"))) throw new Error("the confirm shows a detail after " + what);
        if (d.querySelector(".pr-dlg-close")) throw new Error("the confirm has an X after " + what);
        if (foot.length !== 2 || cancel.textContent !== CANCEL || act.textContent !== c.action || !act.classList.contains("ember-destructive"))
            throw new Error("the confirm's foot is not Cancel then " + c.action + " in the danger look after " + what);
        if (document.activeElement !== cancel) throw new Error("Cancel does not hold the keyboard after " + what + ": " + where());
        var layer = d.closest(".pr-dialog-layer");
        var w = d.getBoundingClientRect().width, room = layer.getBoundingClientRect().width;
        if (Math.abs(w - Math.min(560, room)) > 0.5) throw new Error("the confirm is " + w + " wide after " + what);
        var live = Array.prototype.filter.call(document.body.children, function (n) {
            return n !== layer && n.tagName !== "SCRIPT" && !n.hasAttribute("inert");
        });
        if (live.length || document.body.lastElementChild !== layer) throw new Error("the page under the confirm is not turned off after " + what);
        return { el: d, cancel: cancel, act: act };
    }

    // The confirm gone, nothing left turned off, and the keyboard back on
    // what held it as the confirm opened.
    async function confirmGone(back, what) {
        await B.waitFor(function () { return !q(".cf-dialog"); }, 3000, "the confirm to go after " + what);
        if (document.querySelector("body > [inert]")) throw new Error("part of the page stays turned off after " + what);
        if (!back || !back.isConnected || document.activeElement !== back)
            throw new Error("the keyboard is not back where it was after " + what + ": it is on " + where());
    }

    // Answers the confirm with how and gathers the calls named c.command.
    // The page acts on the answer once the confirm's promise settles, after
    // the click, so the run listens until the confirm has gone and a
    // moment more.
    async function answer(c, d, how, back, what) {
        var heard = B.asks([c.command]), got = [];
        try {
            await how(d);
            await confirmGone(back, what);
            await B.sleep(100);
        } finally { got = heard.stop(); }
        return got;
    }

    // Escape, Enter while no button holds the keyboard, which goes to the
    // default button, Cancel (ConfirmDialog.xaml 19-21), and a click on
    // Cancel. A scripted Enter on a button runs no click, so Enter on
    // Cancel itself is the browser's and is not run here.
    var KEEP = [
        {
            name: "Escape", how: async function (d) {
                if (!await B.press(d.cancel, "Escape", "the confirm's Cancel")) throw new Error("Escape in the confirm was left to the browser");
            }
        },
        {
            name: "Enter", how: async function (d) {
                d.el.focus({ preventScroll: true });
                if (!await B.press(d.el, "Enter", "the confirm with no button holding the keyboard")) throw new Error("Enter in the confirm was left to the browser");
            }
        },
        { name: "Cancel", how: async function (d) { B.click(d.cancel, "the confirm's Cancel"); } }
    ];

    // The three answers that send nothing. open(what) opens the confirm,
    // back() is what held the keyboard as it opened, and kept(what) reads
    // on a fresh connection that the box holds what it held.
    async function keepThree(c, line, open, back, kept) {
        for (var i = 0; i < KEEP.length; i++) {
            var what = KEEP[i].name + " in the " + c.name + " confirm";
            await open(what);
            var d = await confirmShown(c, line, what);
            var got = await answer(c, d, KEEP[i].how, back(), what);
            if (got.length) throw new Error(what + " sent " + got.length + " " + c.command + " calls");
            await B.sleep(500);
            await kept(what);
        }
    }

    // A card's More, then an item of its menu by its words. More takes the
    // keyboard as the mouse's press gives it. The menu slides in as it
    // opens, so the item is clicked once the slide is over, as a person
    // clicks what has come into view. The menu gives the keyboard back to
    // More as it closes (pages/profiles.js, the menu's close).
    async function menuPick(more, words, what) {
        B.reachable(more, "the card's More");
        more.focus();
        if (document.activeElement !== more) throw new Error("the card's More did not take the keyboard before " + what);
        B.click(more, "the card's More");
        var entry = await B.waitFor(function () {
            var all = document.querySelectorAll(".pr-menu-popup .pr-menu-item");
            for (var i = 0; i < all.length; i++) {
                if (all[i].textContent !== words) continue;
                var panel = all[i].closest(".pr-menu");
                return panel && panel.getAnimations().length === 0 ? all[i] : null;
            }
            return null;
        }, 3000, words + " in the card's menu");
        if (entry.getAttribute("aria-disabled") === "true") throw new Error(words + " stands disabled in the card's menu");
        B.click(entry, words + " in the card's menu");
        await B.waitFor(function () { return !q(".pr-menu-popup"); }, 2000, "the card's menu to close");
    }

    // Remove (DevicesPage.xaml 469-475), on the first row of the main
    // list, else on the first row of a fold, which the run opens with a
    // click on its line.
    async function removeAsked() {
        B.step("Remove");
        location.hash = "#/devices";
        var vm = await B.waitFor(function () {
            var r = M.root(), v = r && r.Devices;
            return v && typeof v === "object" && Array.isArray(v.Devices) && v;
        }, 20000, "the Devices page's model");
        var rows = list(vm.Devices).map(mine).filter(function (r) { return r && typeof r === "object"; });
        out.notes.push("the Devices page lists " + many(rows.length, "device"));
        if (!rows.length) {
            out.skipped.push({ file: DEVICES, line: 469, why: "the box lists no device, so no row has an X" });
            return;
        }
        var first = await B.waitFor(function () {
            var all = Array.prototype.filter.call(document.querySelectorAll(".dv-row"), function (n) { return n.boxRowView && n.boxRowView.row; });
            return all.filter(function (n) { return !n.closest(".dv-fold"); })[0] || all[0] || null;
        }, 10000, "a device's row");
        var id = first.boxRowView.row.$id;
        var f = first.closest(".dv-fold");
        if (f && f.boxFold && !f.boxFold.expanded) {
            B.click(f.querySelector(".fold-head"), "the line of the fold that holds the row");
            await B.waitFor(function () { return f.boxFold.expanded; }, 3000, "the fold to open");
            fold = f;
            out.notes.push("the row sat in a closed fold, which the run opened");
        }
        var line = format(REMOVE.line, text(M.byId(id).DeviceName));
        var x = null;
        async function open(what) {
            if (q(".cf-dialog")) throw new Error("a confirm is open before " + what);
            var row = await B.waitFor(function () {
                var all = document.querySelectorAll(".dv-row");
                for (var i = 0; i < all.length; i++) {
                    if (all[i].boxRowView && all[i].boxRowView.row && all[i].boxRowView.row.$id === id) return all[i];
                }
                return null;
            }, 5000, "the device's row");
            x = row.querySelector(".dv-x");
            B.reachable(x, "the row's X");
            x.focus();
            if (document.activeElement !== x) throw new Error("the row's X did not take the keyboard before " + what);
            B.click(x, "the row's X");
        }
        async function kept(what) {
            var fr = await B.fresh();
            var on = list(fr.get(vm.$id, "Devices")).some(function (r) {
                var o = theirs(fr, r);
                return (!!r && r.$ref === id) || (!!o && o.$id === id);
            });
            if (!on) throw new Error("a fresh connection does not list the device after " + what);
        }
        await keepThree(REMOVE, line, open, function () { return x; }, kept);
        out.notes.push("Remove: Escape, Enter and Cancel sent no RemoveDevice, and a fresh connection listed the device after each");
        out.skipped.push({ file: DEVICES, line: 469, why: "the run answers the confirm without its Remove, which would forget the device and its settings" });
    }

    // Unassign (PadPage.xaml 2794-2801), on the first slot that lists a
    // device with an InstanceGuid, since the page asks about no other
    // (pages/pad.js askToUnassign).
    async function unassignAsked() {
        B.step("Unassign");
        function devs(p) {
            return list(p && p.MappedDevices).map(mine).filter(function (d) { return d && typeof d === "object" && hasGuid(d.InstanceGuid); });
        }
        var pads = list(M.root().Pads).map(mine).filter(function (p) { return p && typeof p === "object"; });
        var withDevice = pads.filter(function (p) { return devs(p).length > 0; });
        out.notes.push("the box lists " + many(pads.length, "slot") + ", " + withDevice.length + " of them with a device");
        if (!withDevice.length) {
            out.skipped.push({ file: PAD, line: 2794, why: "no slot lists a device, so no pill has an X" });
            return;
        }
        var pad = withDevice[0], padId = pad.$id, dev = devs(pad)[0], devId = dev.$id, guid = dev.InstanceGuid;
        var controller = text(pad.OutputTypeDisplayName) + " #" + (pad.TypeInstanceLabel == null ? "" : pad.TypeInstanceLabel);
        var line = format(UNASSIGN.line, text(dev.Name), controller);
        location.hash = "#/pad/" + (pad.PadIndex + 1);
        var x = null;
        function padNow() { return M.byId(padId); }
        async function open(what) {
            if (q(".cf-dialog")) throw new Error("a confirm is open before " + what);
            var pill = await B.waitFor(function () {
                var at = list(padNow().MappedDevices).map(mine).indexOf(M.byId(devId));
                var p = at >= 0 ? document.querySelectorAll(".pad-device-list > .pad-device")[at] : null;
                var n = p && p.querySelector(".pad-device-name");
                return p && n && n.textContent === text(dev.Name) && shown(p) && p;
            }, 15000, "the device's pill");
            x = pill.querySelector(".pad-unassign");
            B.reachable(x, "the pill's X");
            x.focus();
            if (document.activeElement !== x) throw new Error("the pill's X did not take the keyboard before " + what);
            B.click(x, "the pill's X");
        }
        async function kept(what) {
            if (padNow().ConfirmDialog) throw new Error("the page's model reads a confirm open on the slot after " + what);
            var fr = await B.fresh();
            var on = list(fr.get(padId, "MappedDevices")).some(function (r) { var o = theirs(fr, r); return !!o && o.InstanceGuid === guid; });
            if (!on) throw new Error("a fresh connection reads the device off the slot after " + what);
            if (fr.get(padId, "ConfirmDialog")) throw new Error("a fresh connection reads a confirm open on the slot after " + what);
        }
        await keepThree(UNASSIGN, line, open, function () { return x; }, kept);
        out.notes.push("Unassign: Escape, Enter and Cancel sent no UnassignDeviceRequested, and a fresh connection read the device on its slot after each");
        out.skipped.push({ file: PAD, line: 2794, why: "the run answers the confirm without its Unassign, which would take the device off the slot" });
    }

    // Save Current Setup Here (ProfilesPage.xaml 376-378) on the run's own
    // profile: the three answers that send nothing, then Replace.
    async function saveHereAsked() {
        B.step("Save Current Setup Here");
        location.hash = "#/profiles";
        await B.waitFor(function () { var s = settings(); return s && Array.isArray(s.ProfileItems) && q(".pr-new"); }, 20000, "the Profiles page with the box's profiles");
        if (settings().ProfileDialog) throw new Error("the box has a profile dialog open before the run");
        if (named(NAME).length) throw new Error("a test profile is left from an earlier run");
        base = list(settings().ProfileItems).length;

        // New Profile with the run's name, then Save.
        var add = q(".pr-new");
        add.focus();
        B.click(add, "New Profile");
        var dlg = await B.waitFor(function () {
            var d = q(".pr-dialog"), t = d && d.querySelector(".pr-dlg-title");
            return t && t.textContent === "New Profile" && d;
        }, 8000, "New Profile");
        await B.typeThenLeave(dlg.querySelector(".pr-dlg-name"), NAME, "the name box");
        footPress(dlg, "Save");
        await B.waitFor(function () { return !q(".pr-dialog"); }, 8000, "New Profile to close");
        var item = await B.waitFor(function () { var p = named(NAME)[0]; return p && cardOf(NAME) && p; }, 8000, "the run's profile card");
        if (item.ShowsSaveHere !== true || item.IsDefault === true || item.IsActive === true)
            throw new Error("the run's profile does not offer Save Current Setup Here, or is the default or in force");
        var itemId = item.$id, sid = settings().$id;
        var slots = list(M.root().Pads).length, before = list(item.Controllers).length;
        var saved = format(SAVED, NAME), line = format(SAVE_HERE.line, NAME);
        out.notes.push("the box lists " + many(base, "profile") + " before the run, and has " + many(slots, "slot") + ". The run's profile shows " + many(before, "controller"));
        await B.waitFor(function () { return draws(NAME, before); }, 8000, "the run's profile card to draw its " + before + " controllers");

        var more = null;
        async function open(what) {
            if (q(".cf-dialog")) throw new Error("a confirm is open before " + what);
            var card = await B.waitFor(function () { return cardOf(NAME); }, 8000, "the run's profile card");
            more = card.querySelector(".pr-more");
            await menuPick(more, SAVE_HERE.title, what);
        }
        async function kept(what) {
            var fr = await B.fresh();
            var it = fr.obj(itemId);
            if (!it || list(it.Controllers).length !== before) throw new Error("a fresh connection reads the run's profile changed after " + what);
            if (!draws(NAME, before)) throw new Error("the run's profile card draws other controllers after " + what);
            if (text((fr.obj(main().$id) || {}).StatusText) === saved) throw new Error("a fresh connection reads Status_ProfileSetupSaved_Format after " + what);
        }
        await keepThree(SAVE_HERE, line, open, function () { return more; }, kept);

        // Replace: one SaveSetupHereCommand on the run's profile, the box's
        // slots on its card and Status_ProfileSetupSaved_Format on the
        // message line, which the box clears after about five seconds
        // (shell/shell.js, the message line).
        var what = "Replace in the " + SAVE_HERE.name + " confirm";
        await open(what);
        var d = await confirmShown(SAVE_HERE, line, what);
        var got = await answer(SAVE_HERE, d, async function (c) { B.click(c.act, "the confirm's Replace"); }, more, what);
        if (got.length !== 1 || got[0].id !== sid || !got[0].arg || got[0].arg.$id !== itemId)
            throw new Error(what + " sent " + got.length + " SaveSetupHereCommand calls, not one on the run's profile");
        await B.waitFor(function () { return text(main().StatusText) === saved; }, 5000, "the message line to read Status_ProfileSetupSaved_Format");
        var fr = await B.fresh();
        if (text((fr.obj(main().$id) || {}).StatusText) !== saved) throw new Error("a fresh connection does not read Status_ProfileSetupSaved_Format after " + what);
        var it = fr.obj(itemId), now = it ? list(it.Controllers).length : -1;
        if (now !== slots || it.HasNoSlots !== (slots === 0))
            throw new Error("a fresh connection reads the run's profile with " + now + " controllers after " + what + ", not the box's " + slots);
        await B.waitFor(function () { return draws(NAME, slots); }, 8000, "the run's profile card to draw the box's " + slots + " controllers");
        await B.sleep(1500);
        if (document.activeElement !== more) throw new Error("the keyboard is not on the card's More once the box has answered " + what + ": it is on " + where());
        out.notes.push("Replace: one SaveSetupHereCommand, a fresh connection read the run's profile with " + many(now, "controller") + " and Status_ProfileSetupSaved_Format, and its card draws " + many(slots, "picture"));
        if (slots > 0 && before === 0) {
            out.records.push({
                file: PROFILES, line: 376, check: "Save Current Setup Here in a profile card's More asks PadForge's confirm: Profiles_SaveHere as its title, " +
                    "the first sentence of Profiles_SaveHereConfirm_Format with the profile's name under it, no detail and no X, 560 wide, Cancel then Replace in the danger look " +
                    "with Cancel holding the keyboard and the page under it turned off. Escape, Enter while no button holds the keyboard, and Cancel send nothing and leave the profile's " +
                    "controllers as they were, read on a fresh connection. Replace sends one SaveSetupHereCommand on the profile: the box puts the live setup in it and sets Status_ProfileSetupSaved_Format, both read on a fresh connection, " +
                    "where the profile's controllers go from " + before + " to the box's " + slots + ", and its card draws " + many(slots, "picture") + " in place of No controllers. After each answer the keyboard is back on More"
            });
        } else {
            out.notes.push("the box has no slot, or the run's profile had controllers before Replace, so its card cannot show the change, and the run records nothing for Save Current Setup Here");
        }
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 400000);
        await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        await removeAsked();
        await unassignAsked();
        await saveHereAsked();
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        // Clean-up answers an open confirm with Cancel alone. The one action
        // it presses is the Delete of the run's own profile.
        try {
            var pm = q(".pr-menu-popup .pr-menu");
            if (pm) await B.press(pm, "Escape", "the open menu");
            var open = q(".cf-dialog");
            if (open) {
                var c0 = open.querySelector(".pr-dlg-foot > button");
                if (c0) B.click(c0, "the open confirm's Cancel");
                await B.waitFor(function () { return !q(".cf-dialog"); }, 3000, "the open confirm to go");
            }
            var dlg = q(".pr-dialog");
            if (dlg) {
                footPress(dlg, CANCEL);
                await B.waitFor(function () { return !q(".pr-dialog"); }, 8000, "the profile dialog to close");
            }
            if (named(NAME).length) {
                if (location.hash !== "#/profiles") location.hash = "#/profiles";
                var card = await B.waitFor(function () { return cardOf(NAME); }, 15000, "the run's profile card at clean-up");
                await menuPick(card.querySelector(".pr-more"), DELETE, "the run's profile's Delete");
                var yes = await B.waitFor(function () {
                    var all = document.querySelectorAll(".cf-dialog .pr-dlg-foot > button");
                    return all.length === 2 && all[1].textContent === DELETE ? all[1] : null;
                }, 3000, "the confirm's Delete");
                B.click(yes, "the confirm's Delete");
                await B.waitFor(function () { return named(NAME).length === 0; }, 8000, "the run's profile to go");
                var f9 = await B.fresh();
                var left = list(f9.get(settings().$id, "ProfileItems")).length;
                if (base >= 0 && left !== base) throw new Error("a fresh connection reads " + left + " profiles, not " + base);
                out.notes.push("clean-up: the run's profile was deleted, and a fresh connection reads " + many(left, "profile"));
            }
            if (fold && fold.boxFold) fold.boxFold.expand(false);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
