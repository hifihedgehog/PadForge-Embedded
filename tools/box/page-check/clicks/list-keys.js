// Checks what WPF's lists and PadForge's window do on the keyboard, on a box
// that lists no controller and has no dialog open. Start it at #/extras.
//
// - A list (the Chat Commands dialog's): the letters typed find a row, the
//   same letter again finds the next one, the letters lapse after a second,
//   and Page Up, Page Down, Home and End move by a page and to the ends
//   (controls/controls.js, listKeys). A ComboBox's open list does the same.
// - The theme gallery, a list with no scroll view of its own: Page Down goes
//   to its last line and End to its last tile. Ctrl is held, so nothing is
//   picked.
// - A CheckBox takes plus and minus, from either place and with Ctrl, and
//   leaves them with Alt. The Mute and the Favorites key, whose numbers are
//   minus and plus in one browser, change nothing.
// - The starters' list in Get Profiles: a row Ctrl and End brought the focus
//   to is the list's one tab stop, picked or not.
// - The pair dialog's added remotes: the rows take the focus, the arrows,
//   the page keys and the text search.
// - The key picture: a press on a light with Ctrl held, while Select by
//   Pressing Keys is on, takes no pick back. The page leaving with Ctrl held
//   does. The picture is one of two lights the script makes.
// - A press outside a text box, a ComboBox and a list clears the keyboard,
//   a middle press on a button too, and one in a text box or on a list does
//   not. The window gives the
//   keyboard back to the control that held it last.
// - Tab with no control holding the keyboard goes to the window's first tab
//   stop.
// - A section opened by a key takes the focus, one opened by the mouse does
//   not, and the Overlays page's link to Macros & Menus does both.
//
// It makes one controller and deletes it. A check box it turns goes back.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml.cs");
    var made = -1, focused = false, unmapped = null, pairing = null, host2 = null;
    function added() { return pairing ? qa(".bp-dji-added .bp-row", pairing) : []; }
    // Takes the added remotes off again and closes the pair dialog.
    async function clearRemotes() {
        if (!pairing) return;
        while (added().length) {
            var n = added().length;
            B.click(q(".bp-remove", added()[0]), "Remove");
            await B.waitFor(function () { return added().length === n - 1; }, 5000, "a remote to go");
        }
        B.click(q(".bp-cancel", pairing), "the pair dialog's Cancel");
        await B.waitFor(function () { return !shows(q(".bp-dialog")); }, 8000, "the pair dialog to close");
        pairing = null;
    }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function at() { return document.activeElement; }
    function none() { return !at() || at() === document.body; }
    function say(el) { return !el ? "nothing" : el.tagName + "." + el.className + " " + (el.textContent || "").slice(0, 40); }
    function need(ok, what) { if (!ok) throw new Error(what); }
    function rec(file, check) { out.records.push({ line: 0, file: file, check: check }); }

    async function press(el, what, which, mods) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect();
        await pressAt(r.left + r.width / 2, r.top + r.height / 2, which, mods);
    }
    async function pressAt(x, y, which, mods) {
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, which === "right" ? 2 : which === "middle" ? 4 : 1, mods || 0, which);
        await B.mouse("mouseReleased", x, y, 0, mods || 0, which);
    }
    // A key as the control with the keyboard hears it. Says whether the page
    // took it from the browser.
    async function key(k, o) {
        o = o || {};
        var ev = new KeyboardEvent("keydown", {
            key: k, code: o.code || "", keyCode: o.keyCode || 0, ctrlKey: !!o.ctrl, altKey: !!o.alt, shiftKey: !!o.shift,
            bubbles: true, cancelable: true
        });
        (at() || document.body).dispatchEvent(ev);
        await B.sleep(30);
        return ev.defaultPrevented;
    }
    async function type(text) { for (var i = 0; i < text.length; i++) await key(text[i]); }
    // The rows whole in a list's view.
    function whole(list, rows) {
        var v = list.getBoundingClientRect();
        return rows.filter(function (r) { var b = r.getBoundingClientRect(); return b.top >= v.top - 1 && b.bottom <= v.bottom + 1; });
    }
    // Closes the Chat Commands dialog a run that stopped left open.
    async function closeDialog() {
        var f = q(".pr-dialog.cc-dialog");
        if (!f) return;
        B.click(qa(".pr-dlg-foot button", f).filter(function (b) { return b.textContent === "Close"; })[0], "Close");
        await B.waitFor(function () { return !q(".pr-dialog.cc-dialog"); }, 8000, "the dialog to close");
    }
    async function openTile(name) {
        if (!shows(q('#page-extras .ex-extra-page[data-key="' + name + '"]'))) {
            location.hash = "#/extras";
            await B.waitFor(function () { return shows(q("#page-extras")); }, 8000, "Extras");
            var crumb = qa("#page-extras .ex-crumb-link").filter(shows)[0];
            if (crumb) B.click(crumb, "the crumb");
            var tile = await B.waitFor(function () { var t = q('#page-extras .ex-tile[data-key="' + name + '"]'); return shows(t) && t; }, 8000, name + "'s tile");
            await press(q(".ex-open", tile), name + "'s tile");
        }
        return B.waitFor(function () { var p = q('#page-extras .ex-extra-page[data-key="' + name + '"]'); return shows(p) && p; }, 8000, name + "'s page");
    }

    try {
        need(B && M && S, "the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 120000);
        await B.waitFor(function () { return e() && e().$id !== undefined && q("#page-extras .ex-tile"); }, 20000, "the Extras page");
        await closeDialog();
        need(!(S.navItems() || []).length, "run this on a box that lists no controller");
        await B.focusPage(true);
        focused = true;

        // -- Chat Commands' list --
        B.step("the list's letters");
        var page = await openTile("TwitchChat");
        var manage = qa("button", page).filter(function (b) { return b.textContent === "Manage Chat Commands"; })[0];
        await press(manage, "Manage Chat Commands");
        var frame = await B.waitFor(function () { var f = q(".pr-dialog.cc-dialog"); return shows(f) && qa(".cc-row", f).length && f; }, 8000, "the dialog");
        var rows = qa(".cc-row", frame), list = rows[0].parentElement;
        var words = rows.map(function (r) { return q(".cc-row-word", r).textContent; });
        out.notes.push("the list holds " + rows.length + " words");
        need(rows.length > 12, "the list holds too few words for a page");
        function row() { return rows.indexOf(at() && at().closest(".cc-row")); }
        rows[0].focus();
        need(row() === 0, "the first row takes no focus: " + say(at()));
        var goal = -1;
        for (var i = words.length - 1; i > 2 && goal < 0; i--) {
            if (words.filter(function (w) { return w.toLowerCase().indexOf(words[i].toLowerCase()) === 0; }).length === 1) goal = i;
        }
        await type(words[goal]);
        need(row() === goal, "typing " + words[goal] + " went to " + (words[row()] || say(at())));
        await B.sleep(1100);
        await key("!");
        need(row() === 0, "a letter after the second lapsed did not start again at the first row");
        await key("!");
        need(row() === 1, "the same letter again did not go to the next row");
        await B.sleep(1100);
        await key("!", { alt: true });
        need(row() === 1, "a letter with Alt moved the focus");
        B.step("the list's pages");
        await key("Home");
        need(row() === 0, "Home did not go to the first row");
        await key("PageDown");
        var seen = whole(list, rows), one = row();
        need(rows[one] === seen[seen.length - 1] && one > 1, "Page Down did not go to the last row in view, but to " + one);
        await key("PageDown");
        var two = row();
        need(two > one && whole(list, rows).indexOf(rows[two]) >= 0, "Page Down again did not go a page on");
        await key("End");
        need(row() === rows.length - 1, "End did not go to the last row");
        await key("PageUp");
        need(rows[row()] === whole(list, rows)[0], "Page Up did not go to the first row in view");
        await key("PageUp");
        need(row() < rows.length - 1 - (one - 1), "Page Up again did not go a page back");
        out.notes.push("Page Down went from row 0 to " + one + " and " + two);
        rec("Views/ChatCommandsDialog.xaml", "the words typed find a row, the same letter again finds the next, the letters lapse after a second, and Page Up, Page Down, Home and End move by a page and to the ends");
        await press(qa(".pr-dlg-foot button", frame).filter(function (b) { return b.textContent === "Close"; })[0], "Close");
        await B.waitFor(function () { return !q(".pr-dialog.cc-dialog"); }, 8000, "the dialog to close");
        need(at() === manage, "the dialog's end did not give the focus back to Manage Chat Commands: " + say(at()));

        // -- A CheckBox --
        B.step("a check box");
        page = await openTile("Overlays");
        unmapped = e().EnableUnmappedDeviceOverlay;
        M.set(e(), "EnableUnmappedDeviceOverlay", true);
        var box = await B.waitFor(function () {
            return qa('[data-ui="CheckBox"] input', page).filter(function (x) { return !x.disabled && shows(x.closest("label")); })[0];
        }, 8000, "a check box on the Overlays page");
        box.closest("label").scrollIntoView({ block: "center" });
        var was = box.checked;
        box.focus();
        need(at() === box, "the check box takes no focus");
        var tries = [
            ["-", 189, "Minus", {}, false], ["+", 187, "Equal", { shift: true }, true], ["-", 109, "NumpadSubtract", {}, false],
            ["+", 107, "NumpadAdd", {}, true], ["-", 189, "Slash", { ctrl: true }, false], ["+", 187, "BracketRight", { ctrl: true }, true]
        ];
        for (i = 0; i < tries.length; i++) {
            var t = tries[i], o = { keyCode: t[1], code: t[2], shift: t[3].shift, ctrl: t[3].ctrl };
            need(await key(t[0], o), "the check box left " + t[2] + " to the browser");
            need(box.checked === t[4], t[2] + (t[3].ctrl ? " with Ctrl" : "") + " did not set the check box to " + t[4]);
            await B.sleep(200);
            need(box.checked === t[4], "the box took " + t[2] + " back");
        }
        need(!(await key("-", { keyCode: 189, code: "Minus", alt: true })) && box.checked, "the check box took minus with Alt");
        need(!(await key("=", { keyCode: 0, code: "Equal" })) && box.checked, "a key that is neither plus nor minus was taken");
        need(!(await key("AudioVolumeMute", { keyCode: 173, code: "AudioVolumeMute" })) && box.checked, "the Mute key changed the check box");
        M.set(e(), "EnableUnmappedDeviceOverlay", true);
        need(!(await key("BrowserFavorites", { keyCode: 171, code: "BrowserFavorites" })), "the check box took the Favorites key");
        if (box.checked !== was) await key(was ? "+" : "-", { keyCode: was ? 187 : 189 });
        rec("PadForge.App.xaml", "a CheckBox takes plus and minus from the main keys and the number pad, with Ctrl as without, goes by the layout's key and not by its place, and leaves both with Alt");

        // -- A press clears the keyboard --
        B.step("a press on empty ground");
        var title = qa("#page-extras h1, #page-extras h2, #page-extras .page-title").filter(shows)[0];
        var ground = title || page;
        box.focus();
        await press(ground, "the page's heading");
        need(none(), "a press on the page's heading left the keyboard with " + say(at()));
        window.dispatchEvent(new Event("focus"));
        need(at() === box, "the window did not give the keyboard back to the check box: " + say(at()));
        await press(ground, "the page's heading", "right");
        need(none(), "a right press left the keyboard with " + say(at()));
        box.focus();
        await press(qa("#page-extras button").filter(function (x) { return shows(x) && !x.disabled; })[0], "a button", "middle");
        need(none(), "a middle press on a button left the keyboard with " + say(at()));
        var number = qa("#page-extras input").filter(function (x) { return shows(x) && !x.disabled && /^(text|number|search)$/.test(x.type); })[0];
        if (number) {
            number.scrollIntoView({ block: "center" });
            box.focus();
            await press(number, "a text box", "right");
            need(!none(), "a right press in a text box cleared the keyboard");
        } else out.notes.push("the page shows no text box, so a press in one was not made here");
        S.keyboardBack();
        B.step("Tab with nothing focused");
        at().blur();
        await pressAt(ground.getBoundingClientRect().left + 4, ground.getBoundingClientRect().top + 4);
        need(none(), "the press left the keyboard with " + say(at()));
        need(await key("Tab"), "Tab was left to the browser");
        var first = window.BoxUI.tabStops(q("#shell"))[0];
        need(at() === first, "Tab went to " + say(at()));
        out.notes.push("Tab went to " + (first.title || first.getAttribute("aria-label") || first.textContent).trim());
        at().blur();
        need(!(await key("Tab", { shift: true })) && none(), "Shift+Tab was taken");
        rec("MainWindow.xaml.cs", "a press of the left or the right button outside a text box, a ComboBox and a list clears the keyboard, a press in a text box does not, the window gives the keyboard back to the control that held it last, and Tab with no control holding it goes to the first tab stop");

        // -- The theme gallery and a ComboBox --
        B.step("the theme gallery");
        location.hash = "#/settings";
        // The box keeps the group that Settings showed last, and the gallery
        // stands in General.
        var general = await B.waitFor(function () { return qa("#page-settings .st-group-list .st-group-button").filter(shows)[0]; }, 8000, "the groups of Settings");
        if (!general.classList.contains("checked")) B.click(general, "General");
        var gallery = await B.waitFor(function () { return qa('#page-settings [role="listbox"]').filter(shows)[0]; }, 8000, "the theme gallery");
        gallery.scrollIntoView({ block: "center" });
        var tiles = qa('[role="option"]', gallery), theme = JSON.stringify(tiles.map(function (x) { return x.getAttribute("aria-selected"); }));
        need(tiles.length > 3, "the gallery holds " + tiles.length + " tiles");
        function tile() { return tiles.indexOf(at() && at().closest('[role="option"]')); }
        (q("[tabindex]", gallery) && tiles.filter(function (x) { return x.tabIndex === 0; })[0] || tiles[0]).focus();
        await key("End", { ctrl: true });
        need(tile() === tiles.length - 1, "End went to tile " + tile());
        await key("Home", { ctrl: true });
        need(tile() === 0, "Home went to tile " + tile());
        await key("PageDown", { ctrl: true });
        var low = tile();
        need(low > 0, "Page Down stayed on the first tile");
        need(theme === JSON.stringify(tiles.map(function (x) { return x.getAttribute("aria-selected"); })), "a key with Ctrl picked a tile");
        rec("Views/SettingsPage.xaml", "the theme gallery takes Home, End and Page Down with Ctrl, which move the focus and pick nothing. Page Down went to tile " + low + " of " + tiles.length);
        await press(tiles[tile()], "the tile with the focus", "right");
        need(!none(), "a press on a list cleared the keyboard");
        await key("Escape");

        B.step("a ComboBox's list");
        var pick = qa('#page-settings select').filter(function (x) { return x.boxCombo && x.options.length > 6 && shows(x.boxCombo.box) && !x.boxCombo.box.disabled; })[0];
        need(pick, "Settings shows no long ComboBox");
        var combo = pick.boxCombo.box, held = pick.selectedIndex;
        await B.openList(combo, "a ComboBox");
        var popup = await B.listAtRest("a ComboBox");
        function lit() { var x = q(".ui-combo-item.highlight", popup); return x ? +x.dataset.index : -1; }
        var texts = Array.prototype.map.call(pick.options, function (x) { return x.textContent; }), want = -1;
        for (i = texts.length - 1; i > 0 && want < 0; i--) {
            if (!pick.options[i].disabled && texts.filter(function (w) { return w.toLowerCase().indexOf(texts[i].toLowerCase()) === 0; }).length === 1) want = i;
        }
        await key("Home");
        combo.focus();
        await type(texts[want]);
        need(lit() === want, "typing " + texts[want] + " lit item " + lit() + ", not " + want);
        await key("Escape");
        await B.waitFor(function () { return !q(".ui-combo-popup:not(.closing)"); }, 3000, "the list to close");
        need(pick.selectedIndex === held, "the ComboBox's pick changed");
        rec("Views/SettingsPage.xaml", "the words typed in a ComboBox's open list light their item, and Escape leaves the pick");

        // -- The starters, the added remotes and the key picture --
        B.step("the starters");
        M.invoke(M.root().Main.Settings, "GetProfilesCommand", "Starters");
        function starters() { return qa(".gp-starter").filter(shows); }
        await B.waitFor(function () { return starters().length > 5 && starters().indexOf(at()) === 0; }, 8000, "the starters with the focus");
        var last = starters().length - 1;
        await key("PageDown");
        need(starters().indexOf(at()) > 0, "Page Down stayed on the first starter");
        await key("End", { ctrl: true });
        await B.sleep(400);
        need(starters().indexOf(at()) === last && at().getAttribute("aria-selected") === "false", "End with Ctrl went to " + say(at()));
        need(starters().filter(function (x) { return x.tabIndex === 0; }).length === 1 && at().tabIndex === 0, "the row with the focus is not the list's one tab stop");
        await press(q(".gp-dialog .pr-dlg-close") || q(".pr-dlg-close"), "Get Profiles' X");
        await B.waitFor(function () { return !starters().length; }, 8000, "Get Profiles to close");
        rec("Views/GetProfilesDialog.xaml", "End with Ctrl moves the focus to the last starter and picks nothing, and that row is the list's one tab stop");

        B.step("the added remotes");
        location.hash = "#/devices";
        await press(await B.waitFor(function () { var x = q("button.dv-pair"); return shows(x) && x; }, 15000, "Pair a Controller"), "Pair a Controller");
        pairing = await B.waitFor(function () { var x = q(".bp-dialog"); return shows(x) && x; }, 10000, "the pair dialog");
        await B.comboPick(q("select.bp-family", pairing), function (x) { return /DJI/.test(x.textContent); }, "the DJI family");
        var address = await B.waitFor(function () { var x = q(".bp-dji input", pairing); return shows(x) && x; }, 5000, "the address box");
        for (i = 2; i < 8; i++) {
            var had = added().length;
            await B.typeThenLeave(address, "127.0.0." + i, "the address");
            await press(q(".bp-pair", pairing), "Add");
            await B.waitFor(function () { return added().length === had + 1; }, 6000, "remote " + i);
        }
        need(added().filter(function (x) { return x.tabIndex === 0; }).length === 1, "the added remotes are not one tab stop");
        await press(q(".bp-name", added()[1]), "an added remote");
        need(at() === added()[1], "a press on an added remote gave the focus to " + say(at()));
        await key("ArrowDown");
        need(at() === added()[2], "Down went to " + say(at()));
        await key("End");
        need(at() === added()[5] && at().tabIndex === 0, "End went to " + say(at()));
        await key("PageUp");
        need(added().indexOf(at()) >= 0 && at() !== added()[5], "Page Up went to " + say(at()));
        await key("Home");
        await type("127.0.0." + 5);
        need(at() === added()[3], "typing the fourth address went to " + say(at()));
        await clearRemotes();
        rec("Views/PairDeviceDialog.xaml", "the added remotes are one tab stop, a press gives a row the focus, Down, End, Page Up and Home move it, and a typed address finds its row");

        B.step("the key picture");
        location.hash = "#/extras";
        await B.waitFor(function () { return shows(q("#page-extras")); }, 8000, "Extras");
        host2 = document.createElement("div");
        q("#page-extras").prepend(host2);
        var calls = [], kit = new window.BoxPadKit.Source();
        kit.has = function () { return true; };
        kit.invoke = function (view, call) { calls.push(call); };
        var lamps = [0, 1].map(function (n) { return { Index: n, X: n * 60, Y: 0, Width: 50, Height: 30, Legend: "AB"[n], Name: "AB"[n] }; });
        host2.appendChild(window.BoxKeyLights.picture(kit, { Picture: { Sizes: { LegendSize: 10, LegendInset: 4, Width: 200, Height: 40 }, Lights: lamps, Paints: [] } }, { PickByPressing: true }, "two lights"));
        var lights = await B.waitFor(function () { var x = qa(".key-light", host2); return x.length === 2 && x; }, 3000, "the picture's two lights");
        await B.sleep(300);
        lights = qa(".key-light", host2);
        lights.forEach(function (x, n) { if (x.getBoundingClientRect().width < 5) x.style.cssText += ";position:absolute;top:0;width:50px;height:30px;left:" + n * 60 + "px"; });
        qa(".key-lights-canvas, .key-lights-fit", host2).forEach(function (x) { x.style.cssText += ";width:200px;height:40px"; });
        host2.scrollIntoView({ block: "center" });
        lights[0].focus();
        await key("Control", { code: "ControlLeft", keyCode: 17, ctrl: true });
        await B.sleep(80);
        await press(lights[1], "a light", "left", 2);
        need(calls.indexOf("Click") >= 0 && at() === lights[1], "the press did not reach the light: " + calls.join(", "));
        need(calls.indexOf("LeaveByTab") < 0, "a press with Ctrl held took the picks back: " + calls.join(", "));
        await key("Control", { code: "ControlLeft", keyCode: 17, ctrl: true });
        await B.sleep(80);
        lights[1].dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
        need(calls.indexOf("LeaveByTab") >= 0, "the page leaving with Ctrl held took no pick back");
        kit.close();
        rec("Views/KeyLightsView.cs", "a press on a light with Ctrl held while picking by pressing takes no pick back, and the page leaving with Ctrl held does. The two lights are the script's");

        // -- Sections --
        B.step("a section opened by a key");
        location.hash = "#/home";
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return (S.navItems() || []).length === 1; }, 20000, "the controller");
        made = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () { return S.padOf(made); }, 8000, "the controller's settings");
        location.hash = "#/pad/" + (made + 1);
        await B.waitFor(function () { return shows(q("#pad-section-host")); }, 8000, "the controller's page");
        var host = q("#pad-section-host"), strip = qa("#page-pad .section-strip-button").filter(shows);
        await B.section(made, q(".section-name", strip[2]).textContent);
        async function stop() {
            return B.waitFor(function () { return window.BoxUI.tabStops(host)[0]; }, 5000, "a control in the section");
        }
        async function switchTo(tab, what) {
            await B.sleep(1200);
            var from = window.padforge.pad.picked;
            M.set(S.padOf(made), "SelectedConfigTab", tab);
            await B.waitFor(function () { return window.padforge.pad.picked !== from; }, 8000, what);
            await B.sleep(300);
        }
        await B.waitFor(function () { return S.padOf(made).SelectedConfigTab > 0; }, 8000, "the box to hold the section");
        var c = await stop(), tab0 = S.padOf(made).SelectedConfigTab;
        c.focus();
        await key("ArrowLeft", { shift: true, keyCode: 37 });
        await key("Shift", { keyCode: 16 });
        need(host.contains(at()), "the section's first control takes no focus");
        await switchTo(0, "the box's section after a key");
        need(host.contains(at()), "the new section did not take the focus after a key: " + say(at()));
        need(at() === window.BoxUI.tabStops(host)[0], "the focus is not on the section's first control but on " + say(at()));
        c = await stop();
        c.focus();
        document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        await switchTo(tab0, "the box's section after a press");
        need(none() || !host.contains(at()), "the new section took the focus after a press");

        B.step("the Overlays page's link");
        page = await openTile("Overlays");
        var link = q(".ex-note .ex-inline-link", page);
        link.scrollIntoView({ block: "center" });
        link.focus();
        await key("Enter", { keyCode: 13 });
        link.click();
        await B.waitFor(function () { return location.hash === "#/pad/" + (made + 1) && S.padOf(made).SelectedConfigTab === 15; }, 8000, "Macros & Menus");
        await B.waitFor(function () { return host.contains(at()); }, 3000, "Macros & Menus to take the focus, which " + say(at()) + " holds");
        need(at() === window.BoxUI.tabStops(host)[0], "the focus is not on Macros & Menus' first control but on " + say(at()));
        rec("Views/PadPage.xaml.cs", "a section opened while a control of the old one holds the keyboard takes the focus on its first control after a key and not after a press, and the Overlays page's link opens Macros & Menus with the focus in it");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            await closeDialog();
            await clearRemotes();
            if (host2) host2.remove();
            if (unmapped !== null) M.set(e(), "EnableUnmappedDeviceOverlay", unmapped);
            if (made >= 0) {
                location.hash = "#/home";
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !(S.navItems() || []).length; }, 15000, "the test controller to go");
            }
            if (focused) await B.focusPage(false);
        } catch (e2) { out.notes.push("the cleanup stopped: " + String(e2 && e2.message || e2)); }
    }
    return out;
})()
