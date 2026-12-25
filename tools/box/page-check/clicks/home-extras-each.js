// Checks Home's Extras in Use strip (HomePage.xaml 1430-1575 at bb59658c8)
// with each extra by turns on a box: off, it has no tile. On, it has one
// with its live status, the text its page shows, which follows the extra's
// port as it changes, or its own line where it has no status, and a press on
// the tile opens the extra's page
// (ExtraInUse_OpenRequested, HomePage.xaml.cs 152). The line under the tiles
// counts the extras that are off. Twitch Chat is turned on with no channel,
// so it asks for one and connects to nothing. Remote Link is not turned on,
// since it asks public relays for its peers. The run uses ports of its own,
// and puts every switch and port back. It hands back booleans, counts,
// catalog keys and the texts that hold a port, with addresses taken out.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/HomePage.xaml"), startHash = location.hash, made = -1, was = [];
    var PORTS = { MotionServer: ["DsuMotionServerPort", 27451, 27452], GameTelemetry: ["GameTelemetryPort", 27453, 27454],
        WebController: ["WebControllerPort", 27455, 27456], HeadTracking: ["HeadTrackingUdpPort", 27457, 27458] };
    // The box's own words (model/PlatformWords.cs, Box_WaitsForPicture).
    var WAITS = "Shows once a PC\u2019s picture is on this device\u2019s own display.";
    function dash() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function tiles() { return Array.prototype.slice.call(document.querySelectorAll("#page-home .home-extra-tile")); }
    function tile(key) { return document.querySelector('#page-home .home-extra-tile[data-key="' + key + '"]'); }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function plain(t) { return String(t).replace(/(\d{1,3}\.){3}\d{1,3}/g, "ADDR"); }
    async function put(name, value) {
        if (dash()[name] === value) return;
        M.set(dash(), name, value);
        await B.waitFor(function () { return dash()[name] === value; }, 12000, name + " to be " + value);
    }
    try {
        B.deadline(110000);
        await B.waitFor(function () { return dash() && S.extrasOffered && S.navItems; }, 30000, "the graph");
        if (S.navItems().length === 0) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 20000, "the controller");
            made = S.navItems()[0].PadIndex;
        }
        // One with no switch (x.of) has a script of its own (extras-remoteplay.js).
        var all = S.extrasOffered().filter(function (x) { return !x.of; }), some = all.filter(function (x) { return x.key !== "RemoteLink"; });
        for (var i = 0; i < some.length; i++) {
            was.push([some[i].on, dash()[some[i].on]]);
            await put(some[i].on, false);
        }
        check(dash().EnableRemoteLink !== true, "Remote Link is on in this copy");
        check(!dash().TwitchChatChannel, "Twitch Chat has a channel in this copy");
        await B.waitFor(function () { return tiles().length === 0; }, 8000, "no tile with every extra off");

        for (i = 0; i < some.length; i++) {
            var x = some[i], p = PORTS[x.key];
            check(!p || typeof dash()[p[0]] === "number", x.key + " has no " + (p && p[0]));
            if (p) {
                was.push([p[0], dash()[p[0]]]);
                await put(p[0], p[1]);
            }
            await put(x.on, true);
            await B.waitFor(function () { return tile(x.key); }, 12000, "a tile for " + x.key);
            check(tiles().length === i + 1, tiles().length + " tiles with " + (i + 1) + " extras on");
            var line = document.querySelector("#page-home .home-extras-line"), off = all.length - i - 1;
            check(!!line && line.textContent.indexOf(String(off)) === 0, "the line under the tiles does not count " + off);
            // The status, live, or the extra's own line for one with none.
            // One that shows over a PC's picture alone says so while it is
            // open and no PC is on the box's display.
            var says = function () {
                return x.runs && x.runs(dash()) && M.root().RemotePlay.ShowsPc === false ? WAITS
                    : x.statusOf ? x.statusOf(dash()) : x.status ? dash()[x.status] : "On. " + x.line;
            };
            var shown = function () { var s = tile(x.key) && tile(x.key).querySelector(".home-extra-status, .home-extra-online"); return s ? s.textContent : ""; };
            await B.waitFor(function () { return says() && shown() === says(); }, 12000, x.key + "'s status on its tile");
            var read = tile(x.key).querySelector(".home-extra-open").getAttribute("aria-description");
            check(read === (x.status || x.statusOf ? shown() : null), x.key + "'s status is not read out with its tile");
            var first = shown();
            if (p) {
                await B.waitFor(function () { return shown().indexOf(String(p[1])) >= 0; }, 12000, x.key + "'s port in its status, " + plain(first));
                M.set(dash(), p[0], p[2]);
                await B.waitFor(function () { return shown().indexOf(String(p[2])) >= 0 && shown() === says(); }, 15000, x.key + "'s new port in its status");
            }
            out.notes.push(x.key + ": " + plain(first) + (p ? " / then: " + plain(shown()) : ""));
            // The page behind the tile.
            B.click(tile(x.key).querySelector(".home-extra-open"), x.key + "'s tile");
            await B.waitFor(function () {
                if (location.hash.indexOf("#/extras") !== 0) return false;
                var open = Array.prototype.filter.call(document.querySelectorAll("#page-extras .ex-extra-page"), function (e) { return !e.hidden && e.offsetWidth > 0; });
                return open.length === 1 && open[0].textContent.indexOf(x.title) >= 0;
            }, 12000, x.key + "'s own page");
            location.hash = "#/home";
            await B.waitFor(function () { return tile(x.key) && tile(x.key).offsetWidth > 0; }, 8000, "Home again");
        }
        for (i = 0; i < some.length; i++) {
            var gone = some[i].key;
            await put(some[i].on, false);
            await B.waitFor(function () { return !tile(gone); }, 8000, gone + "'s tile to go");
        }
        out.records.push({ line: 1446, check: "Each of " + some.length + " extras has a tile while it is on, with its live status and its page behind it" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e).replace(/[^\x20-\x7e]/g, "?");
        out.records = [];
    }
    try {
        location.hash = startHash;
        for (var k = was.length - 1; k >= 0; k--) await put(was[k][0], was[k][1]);
        if (made >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
            await B.waitFor(function () { return S.navItems().length === 0; }, 20000, "the controller's delete");
        }
    } catch (e2) { out.ok = false; out.error = (out.error || "") + " clean-up: " + String(e2 && e2.message || e2); }
    return out;
})()
