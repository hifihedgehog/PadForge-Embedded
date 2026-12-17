// Clicks the Profiles page's starter profiles (pages/profiles.js,
// buildStarters, ProfilesPage.xaml 530-577) on a box. Run it on the
// Profiles page (--route '#/profiles'). What it checks:
// - The head's words, a tile for each of the ProfilesPage's StarterTilesItems,
//   each with the starter's name, output and description, read by its name.
// - A click on a tile sends StarterTile_Click on its starter once, and the
//   box adds the starter's profile: the profiles count one more, with a
//   new profile under the starter's name, read on a fresh connection.
// - A second click on the same tile within the double-click time adds
//   nothing (AddsStarter, ProfilesPage.xaml.cs 88-103).
// The run deletes the profile it added at the end, whatever happened
// before.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ProfilesPage.xaml");
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        title: "Starter Profiles", // 3561
        hint: "Ready-made profiles for a whole genre. Pick one, assign any controller, and play." // 3562
    };
    var before = [], added = [];
    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function items() { var s = settings(); return list(s && s.ProfileItems); }
    function words(n) { return n ? n.textContent : null; }
    function tiles() { return Array.prototype.slice.call(document.querySelectorAll(".pr-starters .pr-starter")); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    // A profile's delete, through its card's menu and the confirm, as
    // clicks/profile-dialog.js deletes its own.
    async function removeProfile(name) {
        var card = await B.waitFor(function () {
            return Array.prototype.slice.call(document.querySelectorAll(".pr-card")).filter(function (c) { return words(c.querySelector(".pr-name")) === name; })[0];
        }, 8000, "the added profile's card");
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
        await B.waitFor(function () { return !items().some(function (p) { return p && p.Name === name; }); }, 8000, "the added profile's removal");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var starters = await B.waitFor(function () {
            var r = M.root(), v = r && r.ProfilesPage, l = v && list(v.StarterTilesItems);
            return l && l.length && settings() && Array.isArray(settings().ProfileItems) && tiles().length === l.length && l;
        }, 20000, "the starter tiles");
        before = items().map(function (p) { return p.$id; });

        // -- The head and the tiles --
        B.step("the tiles");
        var head = document.querySelector(".pr-starters-head");
        if (words(head.querySelector(".pr-section-title")) !== W.title || words(head.querySelector(".pr-starters-hint")) !== W.hint)
            throw new Error("the head's words read otherwise");
        tiles().forEach(function (t, i) {
            var s = starters[i];
            if (words(t.querySelector(".pr-starter-name")) !== s.Name || words(t.querySelector(".pr-starter-tag")) !== s.OutputLabel
                || words(t.querySelector(".pr-starter-description")) !== s.Description || t.getAttribute("aria-label") !== s.Name)
                throw new Error("tile " + (i + 1) + " reads otherwise than its starter");
        });

        // -- A click, and a second within the double-click time --
        B.step("a click");
        var heard = B.asks(["StarterTile_Click"]);
        var tile = tiles()[0];
        await realClick(tile, "the first tile");
        await realClick(tile, "the first tile again");
        await B.waitFor(function () { return items().length === before.length + 1; }, 8000, "the starter's profile");
        await B.sleep(1500);
        heard.stop();
        added = items().filter(function (p) { return before.indexOf(p.$id) < 0; });
        if (added.length !== 1 || items().length !== before.length + 1) throw new Error("the two clicks added " + added.length + " profiles");
        if (added[0].Name.indexOf(starters[0].Name) !== 0) throw new Error("the added profile is not named for the starter");
        if (heard.got.length !== 2 || heard.got.some(function (g) { return g.id !== starters[0].$id; })) throw new Error("the clicks sent " + heard.got.length + " calls");
        var f = await B.fresh();
        if (list(f.get(settings().$id, "ProfileItems")).length !== before.length + 1) throw new Error("a fresh connection reads another count of profiles");
        out.records.push({ line: 559, check: "the starter tiles show each starter's name, output and description, read by the name. "
            + "A click sends StarterTile_Click and the box adds the starter's profile, and a second click within the "
            + "double-click time adds nothing. Read on a fresh connection" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            var extra = items().filter(function (p) { return before.length && before.indexOf(p.$id) < 0; });
            for (var k = 0; k < extra.length; k++) await removeProfile(extra[k].Name);
            out.notes.push("clean-up: the box lists " + items().length + " profiles, " + before.length + " at the start");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
