// Checks the profile dialog (Views/ProfileDialog.xaml) on a box: New
// Profile and a card's Edit open it, and the page's Save, Cancel, Enter and
// Escape answer it, as a person clicks and types. What the box holds is
// read back on a fresh connection. New Profile's Save only adds a card
// (CreateEmptyProfile, MainWindow.xaml.cs 7035-7055 at bb59658c8), Edit's only renames
// it and stores its rate (EditProfile, 7486-7516), and a profile that is
// not in force is deleted without a load (DeleteListedProfile, 7111-7124),
// so nothing here loads a profile. The test profile is deleted at the end,
// whatever happened before. The polling row's parts are measured at four
// widths of the page with Custom rate picked. Its notes name no profile but
// the test's own.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ProfileDialog.xaml");
    var NAME = "page-check profile dialog", NAME2 = "page-check profile dialog 2";
    var RATE = 1500;
    // The menu item reads Profiles_Edit, "Edit" and an ellipsis
    // (Strings.resx 3640).
    var EDIT = "Edit" + String.fromCharCode(0x2026);
    var base = -1;
    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function items() { var s = settings(); return list(s && s.ProfileItems); }
    function named(name) { return items().filter(function (p) { return p && p.Name === name; }); }
    function dialog() { return document.querySelector(".pr-dialog"); }
    function part(sel, what) {
        var d = dialog(), n = d && d.querySelector(sel);
        if (!n) throw new Error("the dialog has no " + what);
        return n;
    }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function words(n) { return n ? n.textContent : null; }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }

    // The polling row's parts: its label, the list, the custom rate's box,
    // unit and interval, and the reset.
    function rateParts() {
        return [".pr-dlg-label", ".ui-combo", ".pr-rate-box", ".pr-rate-unit", ".pr-rate-custom > .pr-rate-interval", ".quiet-reset"]
            .map(function (sel) { return part(".pr-rate-row " + sel, sel); });
    }

    // The box's open dialog on a fresh connection, or null.
    async function boxDialog() {
        var f = await B.fresh();
        var s = settings();
        return { f: f, d: deref(f, f.get(s.$id, "ProfileDialog")), items: list(deref(f, f.get(s.$id, "ProfileItems"))) };
    }

    function cardOf(name) {
        var cards = document.querySelectorAll(".pr-card");
        for (var i = 0; i < cards.length; i++) {
            if (words(cards[i].querySelector(".pr-name")) === name) return cards[i];
        }
        return null;
    }

    // A card's More, then an item of its menu by its words. A press puts
    // the focus on the More button first, as the mouse's press does. The
    // menu slides in from above inside a popup that clips it (profiles.css,
    // .pr-menu-popup), so the item is clicked once the slide is over, as a person
    // clicks what has come into view.
    async function menu(name, item) {
        var card = await B.waitFor(function () { return cardOf(name); }, 8000, "the test profile's card");
        var more = card.querySelector(".pr-more");
        B.reachable(more, "the card's More");
        more.focus();
        B.click(more, "the card's More");
        var entry = await B.waitFor(function () {
            var all = document.querySelectorAll(".pr-menu-popup .pr-menu-item");
            for (var i = 0; i < all.length; i++) {
                if (words(all[i]) !== item) continue;
                var panel = all[i].closest(".pr-menu");
                return panel && panel.getAnimations().length === 0 ? all[i] : null;
            }
            return null;
        }, 3000, "the menu's " + item);
        B.click(entry, "the menu's " + item);
    }

    async function opened(title) {
        var d = await B.waitFor(function () { return dialog(); }, 8000, "the dialog");
        await B.waitFor(function () { return words(d.querySelector(".pr-dlg-title")) === title; }, 3000, "the title " + title);
        return d;
    }

    async function closed() {
        await B.waitFor(function () { return !dialog(); }, 8000, "the dialog to close");
        var got = await boxDialog();
        if (got.d) throw new Error("a fresh connection still sees a dialog open");
        return got;
    }

    function pressButton(text) {
        var buttons = part(".pr-dlg-foot", "foot").querySelectorAll("button");
        for (var i = 0; i < buttons.length; i++) {
            if (words(buttons[i]) === text) {
                buttons[i].focus();
                B.click(buttons[i], text);
                return;
            }
        }
        throw new Error("the foot has no " + text);
    }

    // The test profile's delete, through the card's menu and the confirm.
    async function remove(name) {
        await menu(name, "Delete");
        var yes = await B.waitFor(function () {
            var all = document.querySelectorAll(".cf-dialog .pr-dlg-foot button");
            for (var i = 0; i < all.length; i++) if (words(all[i]) === "Delete") return all[i];
            return null;
        }, 3000, "the confirm's Delete");
        B.click(yes, "the confirm's Delete");
        await B.waitFor(function () { return named(name).length === 0; }, 8000, "the test profile's removal");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var s = settings(); return s && Array.isArray(s.ProfileItems) && document.querySelector(".pr-new"); }, 20000, "the Profiles page with the box's profiles");
        if (settings().ProfileDialog) throw new Error("the box has a profile dialog open before the run");
        if (named(NAME).length || named(NAME2).length) throw new Error("a test profile is left from an earlier run");
        base = items().length;
        out.notes.push("the box lists " + base + " profiles before the run");
        var add = document.querySelector(".pr-new");

        // New Profile, then Cancel.
        B.step("New Profile, then Cancel");
        add.focus();
        B.click(add, "New Profile");
        var d = await opened("New Profile");
        var name = part(".pr-dlg-name", "name box");
        if (name.value !== "New Profile" || document.activeElement !== name || name.selectionStart !== 0 || name.selectionEnd !== name.value.length)
            throw new Error("New Profile's name box does not show New Profile, focused and selected");
        var got = await boxDialog();
        if (!got.d || got.d.Title !== "New Profile" || got.d.NameBoxText !== "New Profile" || got.d.PollingRateBoxSelectedIndex !== 0 || got.d.ProfileMoreIsExpanded !== false)
            throw new Error("the box's New Profile dialog is not as PadForge opens it");
        if (part(".pr-dlg-more-toggle", "More").getAttribute("aria-expanded") !== "false") throw new Error("New Profile's More is open");
        pressButton("Cancel");
        got = await closed();
        if (got.items.length !== base) throw new Error("Cancel changed the profiles");
        if (document.activeElement !== add) throw new Error("the focus did not go back to New Profile");

        // A blank name: Save leaves the dialog open with the focus in the
        // name. Then Escape.
        B.step("a blank name");
        add.focus();
        B.click(add, "New Profile");
        d = await opened("New Profile");
        name = part(".pr-dlg-name", "name box");
        await B.typeThenLeave(name, "   ", "the name box");
        pressButton("Save");
        await B.sleep(1500);
        if (dialog() !== d) throw new Error("Save with a blank name closed the dialog");
        if (document.activeElement !== name) throw new Error("Save with a blank name left the focus out of the name");
        got = await boxDialog();
        if (!got.d || got.items.length !== base) throw new Error("Save with a blank name closed the box's dialog or added a profile");
        await B.press(name, "Escape");
        got = await closed();
        if (got.items.length !== base) throw new Error("Escape changed the profiles");
        if (document.activeElement !== add) throw new Error("the focus did not go back to New Profile after Escape");
        out.records.push({ line: 20, check: "Cancel and Escape close New Profile with nothing saved: Settings.ProfileDialog null and the profiles unchanged on a fresh connection, and the focus back on New Profile" });

        // New Profile with a name and Custom rate 1500, then Save.
        B.step("New Profile saved");
        add.focus();
        B.click(add, "New Profile");
        d = await opened("New Profile");
        name = part(".pr-dlg-name", "name box");
        await B.typeThenLeave(name, NAME, "the name box");
        var toggle = part(".pr-dlg-more-toggle", "More");
        B.click(toggle, "More");
        if (toggle.getAttribute("aria-expanded") !== "true" || !shown(part(".pr-rate-row", "polling row"))) throw new Error("More did not open on a click");
        var select = part("select.pr-rate-select", "polling list");
        var custom = part(".pr-rate-custom", "custom panel");
        if (shown(custom)) throw new Error("the custom panel shows before Custom rate is picked");
        await B.comboPick(select, function (o) { return o.textContent === "Custom rate"; }, "the polling list");
        await B.waitFor(function () { return shown(custom); }, 2000, "the custom panel");
        for (var wide of [1440, 900, 640, 360]) {
            await B.viewSize(wide, 900);
            await B.rowHolds(part(".pr-rate-row", "polling row"), rateParts(), "the polling row at " + wide);
        }
        await B.viewSize();
        var input = part(".pr-rate-box input", "custom box");
        // The clear button, which shows while the box has the keyboard and
        // holds text, empties it, and the interval goes with the text.
        var clear = part(".pr-rate-box .ui-clear", "clear button");
        input.focus();
        input.value = "777";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        if (!shown(clear)) throw new Error("the custom box holds text and the keyboard and shows no clear button");
        if (words(part(".pr-rate-interval", "interval")) !== "1.29 ms") throw new Error("the interval does not follow the typed text");
        B.reachable(clear, "the clear button");
        clear.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true }));
        clear.click();
        if (input.value !== "" || shown(clear) || document.activeElement !== input) throw new Error("the clear button did not empty the custom box, or took the keyboard");
        var none = words(part(".pr-rate-interval", "interval"));
        out.notes.push("the custom box's clear button emptied it, and the interval then read " + JSON.stringify(none));
        if (none === "1.29 ms") throw new Error("the interval still reads the cleared rate");
        await B.typeThenLeave(input, String(RATE), "the custom box");
        var ms = words(part(".pr-rate-interval", "interval"));
        if (ms !== "0.667 ms") throw new Error("the interval reads " + ms + " for " + RATE);
        pressButton("Save");
        got = await closed();
        if (got.items.length !== base + 1 || got.items.filter(function (p) { return deref(got.f, p).Name === NAME; }).length !== 1)
            throw new Error("Save did not add one profile with the typed name");
        await B.waitFor(function () { return named(NAME).length === 1 && cardOf(NAME); }, 8000, "the new profile's card");

        // The card's menu closes as the page's window loses the focus, as a
        // ContextMenu closes when the app is deactivated (Popup.cs
        // 1753-1759 and 1790-1801, ContextMenu.cs 505-508). The headless
        // page raises no blur of its own, so the run raises it.
        B.step("the card's menu as the window loses the focus");
        var more0 = cardOf(NAME).querySelector(".pr-more");
        B.reachable(more0, "the card's More");
        more0.focus();
        B.click(more0, "the card's More");
        await B.waitFor(function () { return document.querySelector(".pr-menu-popup"); }, 3000, "the card's menu");
        window.dispatchEvent(new Event("blur"));
        await B.waitFor(function () { return !document.querySelector(".pr-menu-popup"); }, 2000, "the menu to close as the window lost the focus");
        if (more0.getAttribute("aria-expanded") !== "false") throw new Error("More still reads expanded after its menu closed");
        out.notes.push("the card's menu closed as the window lost the focus");

        // Edit reads back the name, Custom rate and the rate, with More
        // open. The reset, a new name and Enter save it on the global rate.
        B.step("Edit, read back");
        await menu(NAME, EDIT);
        d = await opened("Edit Profile");
        got = await boxDialog();
        var choices = list(deref(got.f, got.d && got.d.PollingRateBoxItems)).map(function (c) { return deref(got.f, c); });
        var customAt = choices.findIndex(function (c) { return c && c.IsCustom === true; });
        if (!got.d || got.d.NameBoxText !== NAME || got.d.PollingRateBoxSelectedIndex !== customAt || got.d.CustomPollingHz !== RATE || got.d.ProfileMoreIsExpanded !== true)
            throw new Error("Edit does not read back the name, Custom rate and " + RATE + " with More open");
        name = part(".pr-dlg-name", "name box");
        select = part("select.pr-rate-select", "polling list");
        input = part(".pr-rate-box input", "custom box");
        if (name.value !== NAME || select.selectedIndex !== customAt || input.value !== String(RATE) || !shown(part(".pr-rate-custom", "custom panel"))
            || words(part(".pr-rate-interval", "interval")) !== "0.667 ms" || part(".pr-dlg-more-toggle", "More").getAttribute("aria-expanded") !== "true")
            throw new Error("the page's Edit dialog does not show what the box read back");
        B.click(part(".pr-rate-row .quiet-reset", "polling reset"), "the polling reset");
        if (select.selectedIndex !== 0 || shown(part(".pr-rate-custom", "custom panel"))) throw new Error("the reset did not put the list back at its first entry");
        await B.typeThenLeave(name, NAME2, "the name box");
        await B.press(name, "Enter");
        got = await closed();
        await B.waitFor(function () { return named(NAME2).length === 1 && !named(NAME).length; }, 8000, "the rename");
        if (got.items.length !== base + 1) throw new Error("Edit's Save changed the number of profiles");

        // Edit again: the global rate, More closed. Escape cancels.
        B.step("Edit again");
        await menu(NAME2, EDIT);
        d = await opened("Edit Profile");
        got = await boxDialog();
        if (!got.d || got.d.NameBoxText !== NAME2 || got.d.PollingRateBoxSelectedIndex !== 0 || got.d.ProfileMoreIsExpanded !== false)
            throw new Error("Edit does not read back the new name on the global rate with More closed");
        if (part(".pr-dlg-more-toggle", "More").getAttribute("aria-expanded") !== "false") throw new Error("the page opened More for a profile on the global rate");
        await B.press(part(".pr-dlg-name", "name box"), "Escape");
        await closed();
        if (named(NAME2).length !== 1) throw new Error("Escape changed the profile");

        out.records.push({ line: 26, check: "Save with a typed name and Custom rate " + RATE + " adds one profile, read on a fresh connection, and its Edit reads back the name, Custom rate and " + RATE + ". Enter in the name saves a new name. Save with a blank name keeps the dialog open with the focus in the name" });
        out.records.push({ line: 37, check: "New Profile's name box shows New Profile, focused and selected, and a typed name is the saved profile's name, read on a fresh connection" });
        out.records.push({ line: 85, check: "More opens on a click, and Edit opens it for a profile with its own rate and leaves it closed for one on the global rate, as the box reads ProfileMoreIsExpanded" });
        out.records.push({ line: 91, check: "Custom rate picked in the list shows the custom box, and Edit reads back the index of Custom rate on a fresh connection" });
        out.records.push({ line: 98, check: RATE + " typed in the custom box shows 0.667 ms and is the saved rate, read back by Edit as CustomPollingHz " + RATE });
        out.records.push({ line: 111, check: "The reset puts the list back at its first entry and hides the custom box, and the next Edit reads index 0 on a fresh connection" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (dialog()) {
                pressButton("Cancel");
                await B.waitFor(function () { return !dialog(); }, 8000, "the dialog to close at clean-up");
            }
            var left = named(NAME).length + named(NAME2).length;
            if (named(NAME).length) await remove(NAME);
            if (named(NAME2).length) await remove(NAME2);
            if (left) {
                var after = await boxDialog();
                if (base >= 0 && after.items.length !== base) throw new Error("a fresh connection reads " + after.items.length + " profiles, not " + base);
                out.notes.push("the test profile was deleted, and a fresh connection reads " + after.items.length + " profiles");
            }
        } catch (e) {
            out.ok = false;
            out.records = [];
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
