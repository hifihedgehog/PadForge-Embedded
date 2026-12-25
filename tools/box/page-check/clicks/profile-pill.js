// Clicks the title bar's profile pill and its switcher (shell/shell.js,
// MainWindow.xaml 128-131 and MainWindow.xaml.cs 5834-6029) on a box. Run
// it on the Profiles page (--route '#/profiles'). The run makes a test
// profile through New Profile, as clicks/profile-dialog.js does, and
// deletes it at the end. What it checks:
// - The pill's words: Profile and the active profile's name, its name and
//   tooltip "Active profile:" and the name.
// - A click opens the switcher under the pill with a row for each of the
//   Profiles page's profiles, the active one's flame lit and its name in
//   the hot ember, and a click on the pill while it is open closes it.
//   The active row alone is the current one to a screen reader.
// - On the Profiles page a card's Load button is named for its profile.
// - A row's click closes the switcher and sends
//   ActivateProfileFromSwitcher with its row, and the box loads the
//   profile: ActiveProfileInfo names it, which the pill shows, read on a
//   fresh connection. The Default row goes back.
// - Opened from the keyboard, the first row takes the focus, Down moves
//   it, Escape closes the switcher and the focus goes back to the pill.
// - Drawn again while it is open, it keeps the keyboard on its row.
// - A press outside closes it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("MainWindow.xaml");
    var NAME = "page-check profile pill", made = false, startActive = null;
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = { label: "Profile", active: "Active profile:" }; // 162, 3576

    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function items() { var s = settings(); return list(s && s.ProfileItems); }
    function named(name) { return items().filter(function (p) { return p && p.Name === name; }); }
    function words(n) { return n ? n.textContent : null; }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function pill() { return document.getElementById("tb-profile"); }
    function sw() { var s = document.querySelector(".pf-switcher"); return s && shown(s) ? s : null; }
    function rows() { var s = sw(); return s ? Array.prototype.slice.call(s.querySelectorAll(".pf-switcher-row")) : []; }
    function dialog() { return document.querySelector(".pr-dialog"); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function activeIs(name, what) {
        await B.waitFor(function () { return settings().ActiveProfileInfo === name && words(pill().querySelector(".tb-pill-name")) === name; }, 8000, what);
        var f = await B.fresh();
        if (f.get(settings().$id, "ActiveProfileInfo") !== name) throw new Error(what + ": a fresh connection reads another profile");
        var said = W.active + " " + name;
        if (pill().title !== said || pill().getAttribute("aria-label") !== said) throw new Error(what + ": the pill's tooltip or name reads otherwise");
    }
    function rowOf(name) { return rows().filter(function (r) { return words(r.querySelector(".pf-switcher-name")) === name; })[0] || null; }

    // New Profile with a name, then Save, as clicks/profile-dialog.js does.
    async function makeProfile() {
        var add = await B.waitFor(function () { return document.querySelector(".pr-new"); }, 15000, "New Profile");
        add.focus();
        B.click(add, "New Profile");
        var d = await B.waitFor(function () { return dialog(); }, 8000, "the dialog");
        var name = d.querySelector(".pr-dlg-name");
        await B.typeThenLeave(name, NAME, "the name box");
        var save = Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot button")).filter(function (b) { return words(b) === "Save"; })[0];
        save.focus();
        B.click(save, "Save");
        await B.waitFor(function () { return !dialog() && named(NAME).length === 1; }, 8000, "the test profile");
        made = true;
    }

    // The test profile's delete, through the card's menu and the confirm.
    async function removeProfile() {
        var card = await B.waitFor(function () {
            return Array.prototype.slice.call(document.querySelectorAll(".pr-card")).filter(function (c) { return words(c.querySelector(".pr-name")) === NAME; })[0];
        }, 8000, "the test profile's card");
        var more = card.querySelector(".pr-more");
        more.focus();
        B.click(more, "the card's More");
        var entry = await B.waitFor(function () {
            var all = document.querySelectorAll(".pr-menu-popup .pr-menu-item");
            for (var i = 0; i < all.length; i++) {
                if (words(all[i]) !== "Delete") continue;
                var panel = all[i].closest(".pr-menu");
                return panel && panel.getAnimations().length === 0 ? all[i] : null;
            }
            return null;
        }, 3000, "the menu's Delete");
        B.click(entry, "the menu's Delete");
        var yes = await B.waitFor(function () {
            var all = document.querySelectorAll(".cf-dialog .pr-dlg-foot button");
            for (var i = 0; i < all.length; i++) if (words(all[i]) === "Delete") return all[i];
            return null;
        }, 3000, "the confirm's Delete");
        B.click(yes, "the confirm's Delete");
        await B.waitFor(function () { return named(NAME).length === 0; }, 8000, "the test profile's removal");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var s = settings(); return s && Array.isArray(s.ProfileItems) && pill(); }, 20000, "the box's profiles and the pill");
        if (named(NAME).length) throw new Error("a test profile is left from an earlier run");
        startActive = settings().ActiveProfileInfo;
        var defaults = items().filter(function (p) { return p && p.IsDefault === true; });
        if (defaults.length !== 1) throw new Error(defaults.length + " Default rows in the profiles");
        var defaultName = defaults[0].Name;

        // -- The pill --
        B.step("the pill");
        if (words(pill().querySelector(".tb-pill-label")) !== W.label) throw new Error("the pill's word reads otherwise");
        await activeIs(startActive, "the active profile at the start");
        B.step("a test profile");
        await makeProfile();
        var loads = Array.prototype.slice.call(document.querySelectorAll(".pr-card")).filter(function (c) { return shown(c.querySelector(".pr-load")); });
        if (!loads.length) throw new Error("no card offers Load");
        loads.forEach(function (c) {
            var is = c.querySelector(".pr-load").getAttribute("aria-label"), name = words(c.querySelector(".pr-name"));
            if (is !== "Load: " + name) throw new Error("the Load button of a card is named " + is);
        });

        // -- The switcher --
        B.step("the switcher");
        await realClick(pill(), "the pill");
        await B.waitFor(function () { return rows().length === items().length; }, 4000, "the switcher's rows");
        var want = items().map(function (p) { return p.Name; }).join("|");
        var got = rows().map(function (r) { return words(r.querySelector(".pf-switcher-name")); }).join("|");
        if (got !== want) throw new Error("the switcher lists " + rows().length + " rows, not the profiles in their order");
        var lit = rows().filter(function (r) { return r.classList.contains("active"); });
        var activeItem = items().filter(function (p) { return p.IsActive === true; })[0];
        if (lit.length !== 1 || !activeItem || words(lit[0].querySelector(".pf-switcher-name")) !== activeItem.Name
            || !lit[0].querySelector(".flame.lit")) throw new Error("the active row is not the one lit");
        var current = rows().filter(function (r) { return r.getAttribute("aria-current") === "true"; });
        if (current.length !== 1 || current[0] !== lit[0]) throw new Error(current.length + " rows are the current one to a screen reader, or it is not the active one");
        var pr = pill().getBoundingClientRect(), sr = sw().getBoundingClientRect();
        if (Math.abs(sr.top - pr.bottom - 10) > 1) throw new Error("the switcher stands " + (sr.top - pr.bottom) + " under the pill");
        await realClick(pill(), "the pill again");
        await B.waitFor(function () { return !sw(); }, 3000, "the switcher closed by the pill");
        await B.sleep(400);
        if (sw()) throw new Error("the pill's press opened the switcher again");

        // -- A row --
        B.step("a row");
        await realClick(pill(), "the pill");
        var row = await B.waitFor(function () { return rowOf(NAME); }, 4000, "the test profile's row");
        var heard = B.asks(["ActivateProfileFromSwitcher"]);
        await realClick(row, "the test profile's row");
        await activeIs(NAME, "the test profile loaded");
        heard.stop();
        if (heard.got.length !== 1 || !heard.got[0].arg || heard.got[0].arg.$ref !== named(NAME)[0].$id) throw new Error("the row sent " + heard.got.length + " calls");
        if (sw()) throw new Error("the row's click left the switcher open");
        await B.sleep(400);
        await realClick(pill(), "the pill");
        var back = await B.waitFor(function () { return rowOf(defaultName); }, 4000, "the Default row");
        await realClick(back, "the Default row");
        await activeIs(defaultName, "Default again");
        out.records.push({ line: 128, check: "the pill shows Profile and the active profile, tipped Active profile: and its name. "
            + "A click opens the switcher under it with a row for each profile, the active one lit, and a click on the pill "
            + "closes it. A row's click closes it and sends ActivateProfileFromSwitcher, which loads the profile, and "
            + "Default's row goes back. Read on a fresh connection" });

        // -- The keyboard and a press outside --
        B.step("the keyboard");
        await B.sleep(400);
        pill().focus();
        await B.press(pill(), "Enter", "the pill");
        pill().click();
        var first = await B.waitFor(function () { var r = rows(); return r.length && r[0]; }, 3000, "the switcher from the keyboard");
        await B.waitFor(function () { return document.activeElement === first; }, 2000, "the first row's focus");
        await B.press(first, "ArrowDown", "the first row");
        if (document.activeElement !== rows()[1]) throw new Error("Down did not move the focus to the second row");
        // The box sends its profiles anew, as when a game loads another one.
        M.receive({ op: "change", id: settings().$id, prop: "ProfileItems", value: items().map(function (p) { return { $ref: p.$id }; }) });
        if (document.activeElement !== rows()[1]) throw new Error("the switcher drawn again lost the keyboard's place in it");
        await B.press(rows()[1], "Escape", "the second row");
        await B.waitFor(function () { return !sw() && document.activeElement === pill(); }, 3000, "Escape's close and the pill's focus");
        // Any close holds the pill off for 300 ms (5850-5853).
        await B.sleep(400);
        await realClick(pill(), "the pill");
        await B.waitFor(function () { return !!sw(); }, 3000, "the switcher again");
        var hb = document.querySelector("#titlebar .tb-head").getBoundingClientRect();
        await B.mouse("mouseMoved", hb.left + 4, hb.top + 4, 0);
        await B.mouse("mousePressed", hb.left + 4, hb.top + 4, 1);
        await B.mouse("mouseReleased", hb.left + 4, hb.top + 4, 0);
        await B.waitFor(function () { return !sw(); }, 3000, "a press outside's close");
        out.notes.push("opened from the keyboard the first row took the focus, Down moved it, Escape closed the switcher "
            + "and gave the pill the focus, and a press outside closed it");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (sw()) document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
            if (made && settings().ActiveProfileInfo === NAME) {
                await realClick(pill(), "the pill");
                var d0 = await B.waitFor(function () { return rows().filter(function (r) { return !r.classList.contains("active"); })[0]; }, 4000, "a row to leave the test profile");
                await realClick(d0, "a row to leave the test profile");
                await B.waitFor(function () { return settings().ActiveProfileInfo !== NAME; }, 8000, "the test profile left");
            }
            if (named(NAME).length) await removeProfile();
            out.notes.push("clean-up: the box lists " + items().length + " profiles");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
