// Checks Home's Extras in Use strip (HomePage.xaml 1430-1575) with at least
// one extra on: the heading, a tile for each extra that is on, whether each
// shows a status or the "On." line, its action, and the line that counts
// the others. Then a press on the first tile's face must open that extra's
// page on Extras (ExtraInUse_OpenRequested, HomePage.xaml.cs 152). Home
// draws the strip in HomeContent, which shows once the box lists a
// controller, so with none the run makes one with no device, as Add a
// Controller's Xbox tile does (CreateController): restore the settings
// after it. It hands back booleans, counts and catalog keys only: an
// extra's status can hold an address.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/HomePage.xaml");
    try {
        B.deadline(60000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length === 0) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            out.notes.push("made a controller with no device");
        }
        var head = await B.waitFor(function () {
            var h2 = document.querySelector("#page-home .home-extras-head h2");
            return h2 && h2.textContent === "Extras in Use" && h2;
        }, 20000, "the Extras in Use heading");
        var tiles = Array.prototype.slice.call(document.querySelectorAll("#page-home .home-extra-tile"));
        if (!tiles.length) throw new Error("no tile under the heading");
        out.records.push({ line: 1446, check: "the heading reads Extras in Use with " + tiles.length + " extra(s) on" });
        tiles.forEach(function (t) {
            var status = !!t.querySelector(".home-extra-status"), online = t.querySelector(".home-extra-online");
            out.notes.push(t.getAttribute("data-key") + ": status shown " + status + ", On. line " + !!online
                + ", action " + !!t.querySelector(".home-extra-action") + ", lit " + t.classList.contains("lit"));
            if (status === !!online) throw new Error(t.getAttribute("data-key") + " shows both or neither of status and the On. line");
        });
        var line = document.querySelector("#page-home .home-extras-line");
        var link = line && line.querySelector(".home-extras-link");
        if (line) {
            if (!link || link.textContent !== "Extras") throw new Error("the line's link does not read Extras");
            out.records.push({ line: 1560, check: "the rest line counts " + (line.textContent.match(/^\d+/) || ["?"])[0] + " more, its link Extras" });
        } else {
            out.notes.push("no rest line: every extra of the page is on");
        }
        var key = tiles[0].getAttribute("data-key");
        B.click(tiles[0].querySelector(".home-extra-open"), "the first tile's face");
        await B.waitFor(function () {
            if (location.hash.indexOf("#/extras") !== 0) return false;
            var cat = document.querySelector("#page-extras .ex-catalog");
            return cat && cat.hidden === true;
        }, 15000, "the extra's page on Extras");
        out.records.push({ line: 152, check: "the " + key + " tile opened its page on Extras" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e).replace(/[^\x20-\x7e]/g, "?");
    }
    return out;
})()
