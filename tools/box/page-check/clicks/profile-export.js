// Checks Export on a profile card's menu (Views/ProfilesPage.xaml 379-380)
// on a box. The click invokes ExportProfile, the box writes the file and
// hands it to this page, and the page saves it through a link with the
// file's name (shell.js). The link's click is caught
// here so the browser saves nothing, and the script fetches the file
// itself: a .pfprofile is a zip (ProfileTransfer.cs 13 and 84), which the
// box hands out once (Transfers.Take, Transfers.cs 104-112). Default's
// card is used, since its menu always holds Export, and nothing on the
// box changes. Its notes name no profile.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ProfilesPage.xaml");
    // The menu item reads Profiles_Export, "Export" and an ellipsis
    // (Strings.resx 4392).
    var EXPORT = "Export" + String.fromCharCode(0x2026);
    var caught = [], plain = HTMLAnchorElement.prototype.click;
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function words(n) { return n ? n.textContent : null; }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var s = settings(); return s && Array.isArray(s.ProfileItems) && document.querySelector(".pr-card"); }, 20000, "the Profiles page with the box's profiles");
        HTMLAnchorElement.prototype.click = function () {
            caught.push({ href: this.getAttribute("href"), name: this.download, inPage: document.body.contains(this), hidden: this.hidden });
        };

        // Default's card wears the Built-in tag (ProfilesPage.xaml 437-441).
        B.step("Export on Default's card");
        var card = await B.waitFor(function () {
            var cards = document.querySelectorAll(".pr-card");
            for (var i = 0; i < cards.length; i++) if (shown(cards[i].querySelector(".pr-tag"))) return cards[i];
            return null;
        }, 8000, "Default's card");
        var more = card.querySelector(".pr-more");
        B.reachable(more, "Default's More");
        more.focus();
        B.click(more, "Default's More");
        // The menu slides in from above inside a popup that clips it
        // (profiles.css 231-259), so the item is clicked once the slide is
        // over.
        var entry = await B.waitFor(function () {
            var all = document.querySelectorAll(".pr-menu-popup .pr-menu-item");
            for (var i = 0; i < all.length; i++) {
                if (words(all[i]) !== EXPORT) continue;
                var panel = all[i].closest(".pr-menu");
                return panel && panel.getAnimations().length === 0 ? all[i] : null;
            }
            return null;
        }, 3000, "the menu's Export");
        B.click(entry, "the menu's Export");
        var link = await B.waitFor(function () { return caught[0] || null; }, 20000, "the box's file");
        if (caught.length !== 1) throw new Error(caught.length + " links were clicked, not 1");
        if (!link.inPage || !link.hidden) throw new Error("the link was not a hidden one in the page");
        if (!/^\/transfer\/[0-9a-f]{32}$/.test(link.href)) throw new Error("the link does not point at a transfer");
        if (!/\.pfprofile$/.test(link.name)) throw new Error("the file's name does not end in .pfprofile");
        if (document.querySelector("a[href^='/transfer/']")) throw new Error("the link was left in the page");

        B.step("the file");
        var res = await fetch(link.href, { cache: "no-store" });
        if (res.status !== 200) throw new Error("the file's fetch answered " + res.status);
        var bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4B) throw new Error("the file is not a zip");
        var again = await fetch(link.href, { cache: "no-store" });
        if (again.status !== 404) throw new Error("a second fetch answered " + again.status + ", not 404");
        out.notes.push("the file is a zip of " + bytes.length + " bytes, and a second fetch answered 404");
        out.records.push({ line: 379, check: "Export on Default's More invokes ExportProfile, and the page saves the box's file through one hidden link to /transfer/, named *.pfprofile, which it removes. The file is a zip, served once" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        HTMLAnchorElement.prototype.click = plain;
        if (document.querySelector(".pr-menu-popup")) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    }
    if (!out.ok) out.records = [];
    return out;
})()
