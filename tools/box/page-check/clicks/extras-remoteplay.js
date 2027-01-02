// Checks Extras' Remote Play on the box (pages/extras-remoteplay.js,
// model/PageRoot.RemotePlay.cs): its tile, its page and Home's tile. The run
// turns Remote Link on and names the paired PC, so it is for a copy whose
// network is shut off. args.mode picks the run:
//
// - "alone", a copy with no paired PC. The tile stands after the Web
//   Controller's with its line and its status, has no switch and is not in the
//   count. The status line says that Remote Link is off, and its button opens
//   Remote Link's page. With Remote Link on it says that no PC is paired. The
//   three steps stand in the place of the PCs, and a button there leads to
//   Remote Link too. Use a Display goes off and on, which a fresh connection
//   reads. Home has no tile for it.
// - "away", a copy with a paired PC that is not connected. Its row says so,
//   Watch is dimmed and says why, and Home has no tile.
// - "ready", with that PC connected. The status line names it, Watch opens
//   /play for it in a new tab, which the box answers, and Home has a tile
//   that opens the page. The PC's row on Remote Link's page has Watch too.
//   With args.comes the PC is not there yet when the run starts, and with
//   args.leaves it goes before the run is over. Home, the rows and the status
//   line follow both with no reload.
// - "display", for what a copy without a display cannot have. The page's own
//   copy of the state says that a display is on, that it shows the PC and that
//   the box has no decoder. The buttons follow, as do the display's sizes, HDR,
//   and the outputs with their sound settings.
//
// With args.keep Remote Link stays on, for the run after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, out = B.result("Views/ExtrasPage.xaml");
    var PC = "Living Room PC", back = [], opened = [], ownOpen = window.open, made = -1;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function play() { return M.root() && M.root().RemotePlay; }
    function dash() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function pcs() { return (play().Pcs || []).filter(Boolean); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="RemotePlay"]'); }
    function pageOf(key) { return q('#page-extras .ex-extra-page[data-key="' + key + '"]'); }
    function page() { return pageOf("RemotePlay"); }
    function status() { return q(".ex-rp-status .ex-status-text", page()).textContent; }
    function rows() { return qa(".ex-rp-pc", page()).filter(shows); }
    // Watch in the only paired PC's row on Remote Link's page.
    function linkWatch() { return qa(".ex-peers .ex-peer-button", pageOf("RemoteLink")).filter(function (b) { return b.textContent === "Watch"; })[0]; }
    function homeTile() { return q('#page-home .home-extra-tile[data-key="RemotePlay"]'); }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function record(line, words) { out.records.push({ line: line, check: words }); }
    function soon(fn, what, ms) { return B.waitFor(fn, ms || 6000, what); }
    async function put(obj, prop, value) {
        if (obj()[prop] === value) return;
        M.set(obj(), prop, value);
        await soon(function () { return obj()[prop] === value; }, prop + " to be " + value, 12000);
    }
    // Remote Link's switch, put back at the end.
    async function link(on) {
        if (!back.length) back.push(dash().EnableRemoteLink === true);
        await put(dash, "EnableRemoteLink", on);
    }
    async function openPage() {
        location.hash = "#/extras";
        await soon(function () { return shows(tile()) || shows(page()); }, "Extras");
        if (!shows(page())) B.click(q(".ex-open", tile()), "the tile's face");
        await soon(function () { return shows(page()); }, "Remote Play's page");
    }
    async function toCatalog() {
        B.click(q(".ex-crumb-link", page()), "the crumb");
        await soon(function () { return shows(tile()); }, "the catalog");
    }
    async function toLink() {
        await toCatalog();
        B.click(q('#page-extras .ex-tile[data-key="RemoteLink"] .ex-open'), "Remote Link's tile");
        await soon(function () { return shows(pageOf("RemoteLink")); }, "Remote Link's page");
    }
    async function fromLink() {
        B.click(q(".ex-crumb-link", pageOf("RemoteLink")), "Remote Link's crumb");
        await soon(function () { return shows(tile()); }, "the catalog");
    }
    async function leads(b, what) {
        B.click(b, what);
        await soon(function () { return shows(pageOf("RemoteLink")) && !shows(page()); }, what + " to open Remote Link's page");
        await fromLink();
        await openPage();
    }
    // Home has its extras only with a controller, so the run makes one where
    // the copy has none, and takes it away at the end.
    async function home(there) {
        if (S.navItems().length === 0) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await soon(function () { return S.navItems().length === 1; }, "the controller", 20000);
            made = S.navItems()[0].PadIndex;
        }
        location.hash = "#/home";
        await soon(function () { return shows(q("#page-home .home-extras-head")) && !!homeTile() === there; }, "Home " + (there ? "with" : "without") + " its tile");
    }

    async function alone() {
        await link(false);
        location.hash = "#/extras";
        await soon(function () { return shows(tile()); }, "the tile");
        var keys = qa("#page-extras .ex-tile").map(function (t) { return t.getAttribute("data-key"); });
        check(keys.indexOf("RemotePlay") === keys.indexOf("WebController") + 1, "the tile does not follow the Web Controller's");
        check(q(".ex-tile-title", tile()).textContent === "Remote Play" && q(".ex-tile-line", tile()).textContent === play().Words.Tile && play().Words.Tile !== "", "the tile's words");
        check(!q("input", tile()), "the tile has a switch");
        await soon(function () { return play().Status === "LinkOff" && shows(q(".ex-status", tile())) && q(".ex-status", tile()).textContent === play().StatusText; }, "the tile's status");
        check(!tile().classList.contains("on") && !tile().classList.contains("lit"), "the tile is lit with no PC");
        var switched = S.extrasOffered().filter(function (x) { return !x.of; }), on = switched.filter(function (x) { return dash()[x.on] === true; });
        check(q("#page-extras .ex-count").textContent === on.length + " of " + switched.length + " on", "the count has the extra in it");
        record(424, "The tile stands after the Web Controller's with its status, no switch, and out of the count");

        await openPage();
        check(q(".ex-title", page()).textContent === "Remote Play" && q(".ex-page-titles .ex-line", page()).textContent === play().Words.Description, "the head's words");
        check(!q(".ex-page-switch", page()), "the head has a switch");
        await soon(function () { return status() === "Remote Link is off, so no PC can be reached."; }, "the status line with Remote Link off");
        await leads(q(".ex-rp-status .ex-rp-link", page()), "the status line's button");
        var steps = qa(".ex-rp-steps .ex-step", page()).filter(shows);
        check(steps.length === 3 && rows().length === 0 && !shows(q(".ex-peers", page())), "the three steps do not stand in the place of the PCs");
        await leads(q(".ex-rp-steps .ex-rp-link", page()), "the second step's button");
        await link(true);
        await soon(function () { return play().Status === "NoPcs" && status() === "No PC is paired yet."; }, "the status line with no paired PC", 12000);
        check(!shows(q(".ex-rp-status .ex-rp-link", page())), "the status line keeps its button");
        record(812, "Off and with no PC paired, the status line and the three steps say so, and their buttons open Remote Link's page");

        var box = q('.ex-rp-display input[type="checkbox"]', page()), line = q(".ex-rp-on", page()), hint = q(".ex-rp-hint", page());
        var was = play().UsesDisplay;
        for (var i = 0; i < 2; i++) {
            var wanted = !play().UsesDisplay;
            B.click(box.closest("label"), "Use a Display");
            await soon(function () { return play().UsesDisplay === wanted && box.checked === wanted; }, "Use a Display to go " + (wanted ? "on" : "off"));
            await soon(function () { return line.textContent === (wanted ? "No display is connected." : "While this is off, a desktop or another program can use the display."); }, "the display's line");
            check(shows(hint) === wanted, "the hint does not follow the switch");
            // The box's own word for it, some looks later.
            await B.sleep(2500);
            check(play().UsesDisplay === wanted && box.checked === wanted, "the switch went back by itself");
            check((await B.fresh()).get(play().$id, "UsesDisplay") === wanted, "a fresh connection reads the other value");
        }
        check(play().UsesDisplay === was, "the switch is not where it was");
        record(812, "Use a Display goes off and on, stays, and a fresh connection reads it");
        check(!shows(q(".ex-rp-display select", page())), "a resolution to pick with no display");
        await home(false);
        record(1468, "Home has no tile while no PC can be watched");
    }

    // The paired PC under a made-up name, since the one it has is a computer's.
    async function named() {
        await link(true);
        var peers = M.root().Main.Settings;
        await soon(function () { return (peers.TrustedPeers || []).filter(Boolean).length === 1; }, "one paired PC");
        M.set(peers.TrustedPeers[0], "Name", PC);
        await soon(function () { return pcs().length === 1 && pcs()[0].Name === PC; }, "its name on the page");
    }

    async function away() {
        await named();
        await openPage();
        await soon(function () { return play().Status === "NoneReady" && status() === "No paired PC can be watched right now."; }, "the status line");
        var row = rows()[0], watch = q(".ex-rp-watch", row);
        check(rows().length === 1 && q(".ex-rp-name", row).textContent === PC && q(".ex-peer-state", row).textContent === "Not connected", "the row's words");
        check(watch.disabled && watch.title === "This PC is not connected. Start PadForge there and check that Remote Link is on.", "Watch is not dimmed with its reason");
        check(!shows(q(".ex-rp-show", row)), "Show on Display with no display");
        check(!shows(q(".ex-rp-steps", page())), "the steps stand beside a paired PC");
        await home(false);
        await openPage();
        record(812, "A paired PC that is not connected has its row, a dimmed Watch with its reason, and no tile on Home");
    }

    async function ready() {
        await named();
        if (args.comes) {
            await home(false);
            await soon(function () { return shows(homeTile()); }, "the PC to come", args.waitMs || 30000);
            record(1468, "Home gets the tile once the PC has come");
        }
        await openPage();
        await soon(function () { return play().Status === "Ready" && status() === "Ready to watch: " + PC + "."; }, "the status line with the PC", args.waitMs || 30000);
        var row = rows()[0], watch = q(".ex-rp-watch", row);
        check(q(".ex-peer-state", row).textContent === "Ready" && !watch.disabled, "the row is not ready");
        window.open = function (url, name) { opened.push([url, name]); return null; };
        B.click(watch, "Watch");
        window.open = ownOpen;
        check(opened.length === 1 && /^\/play\?pc=[0-9a-f]{16}$/.test(opened[0][0]) && opened[0][0].slice(9) === pcs()[0].Id && opened[0][1] === "_blank", "Watch opens another address");
        var answer = await fetch(opened[0][0]);
        check(answer.ok && (await answer.text()).indexOf('id="picture"') > 0, "the box does not answer that address with the page that plays");
        record(812, "A PC that is connected has Watch, which opens /play for it in a new tab, and the status line names it");
        await toCatalog();
        check(tile().classList.contains("on") && q(".ex-status", tile()).textContent === status(), "the tile does not name the PC");
        await home(true);
        check(q(".home-extra-status", homeTile()).textContent === play().StatusText, "Home's tile has another status");
        B.click(q(".home-extra-open", homeTile()), "Home's tile");
        await soon(function () { return shows(page()); }, "the page behind Home's tile");
        record(1468, "Home has the tile while a PC can be watched, and it opens the page");
        await toLink();
        await soon(function () { return shows(linkWatch()); }, "Watch in the PC's row on Remote Link's page", 12000);
        check(linkWatch().title === play().Words.WatchTip && linkWatch().getAttribute("aria-label") === "Watch, " + PC, "that Watch does not say what it does");
        opened = [];
        window.open = function (url, name) { opened.push([url, name]); return null; };
        B.click(linkWatch(), "Watch on Remote Link's page");
        window.open = ownOpen;
        check(opened.length === 1 && /^\/play\?pc=[0-9a-f]{8}$/.test(opened[0][0]) && pcs()[0].Id.indexOf(opened[0][0].slice(9)) === 0 && opened[0][1] === "_blank", "that Watch opens another address");
        answer = await fetch(opened[0][0]);
        check(answer.ok && (await answer.text()).indexOf('id="picture"') > 0, "the box does not answer the short address with the page that plays");
        record(1887, "A paired PC that can show its screen has Watch in its row on Remote Link's page, which opens /play for it in a new tab");
        await fromLink();
        await openPage();
        if (args.leaves) {
            await soon(function () { return play().Status === "NoneReady" && q(".ex-peer-state", rows()[0]).textContent === "Not connected" && q(".ex-rp-watch", rows()[0]).disabled; },
                "the PC to go", args.waitMs || 60000);
            check(rows()[0] === row, "the row is another one");
            await toLink();
            // PadForge looks at who is connected every two seconds.
            await soon(function () { return shows(q(".ex-peers .ex-peer", pageOf("RemoteLink"))) && !shows(linkWatch()); }, "Watch to leave the row of a PC that has gone", 12000);
            await fromLink();
            await openPage();
            await home(false);
            record(1468, "The rows, the status line and Home follow a PC that goes");
        }
    }

    async function display() {
        await named();
        await openPage();
        function say(o, values) { Object.keys(values).forEach(function (k) { M.receive({ op: "change", id: o.$id, prop: k, value: values[k] }); }); }
        var pc = pcs()[0], show = q(".ex-rp-show", rows()[0]);
        say(play(), { HasDisplay: true, DisplayText: "Big TV, 1920 x 1080, 60 Hz" });
        check(shows(show) && show.textContent === "Show on Display" && show.disabled === !pc.CanShow, "Show on Display does not come with a display");
        say(pc, { IsReady: true, CanShow: false, ShowText: "This device has no HEVC or H.264 decoder, so its display cannot show the screen of a PC." });
        check(show.disabled && show.title.indexOf("no HEVC or H.264 decoder") > 0 && !q(".ex-rp-watch", rows()[0]).disabled, "without a decoder Watch alone works");
        say(pc, { CanShow: true, StateText: "Ready" });
        check(!show.disabled, "Show on Display stays dimmed");
        say(pc, { IsShown: true });
        check(show.textContent === "Stop" && !show.disabled, "no Stop while the display shows the PC");
        say(play(), { HasDisplay: false });
        check(shows(show), "Stop goes while the PC is still asked");
        say(play(), { HasDisplay: true });
        say(pc, { IsShown: false });
        check(show.textContent === "Show on Display", "Show on Display does not come back");
        record(812, "Show on Display comes with a display, is dimmed without a decoder, and reads Stop while the display shows the PC");

        // The box has no display, so what the page sends is read on its way.
        var size = q(".ex-rp-display select", page()), sent = [], set = M.set;
        function rowShows() { return shows(size.closest(".setting-row")); }
        function options() { return qa("option", size).map(function (x) { return x.textContent; }).join(" | "); }
        say(play(), { Modes: ["Automatic, 3840 x 2160, 60 Hz", "3840 x 2160, 60 Hz", "1920 x 1080, 120 Hz"], HasModes: true, Mode: 0 });
        check(rowShows() && options() === "Automatic, 3840 x 2160, 60 Hz | 3840 x 2160, 60 Hz | 1920 x 1080, 120 Hz" && size.selectedIndex === 0,
            "the display's modes do not come with it");
        M.set = function (obj, prop, value) { sent.push([obj === play(), prop, value]); };
        size.selectedIndex = 2;
        size.dispatchEvent(new Event("change", { bubbles: true }));
        M.set = set;
        check(JSON.stringify(sent) === '[[true,"Mode",2]]', "a pick goes out as " + JSON.stringify(sent));
        await soon(function () { return size.selectedIndex === 0; }, "a pick that the box did not take to go back");
        say(play(), { Mode: 2 });
        check(size.selectedIndex === 2, "the pick does not stand");
        say(play(), { Modes: ["Automatic, 1920 x 1080, 60 Hz", "1920 x 1080, 60 Hz"], Mode: 0 });
        check(options() === "Automatic, 1920 x 1080, 60 Hz | 1920 x 1080, 60 Hz" && size.selectedIndex === 0, "another display keeps the old list");
        say(play(), { Modes: [], HasModes: false });
        check(!rowShows(), "the list stays without a display");
        record(812, "The display's sizes and rates come with it, a pick goes to the box, and another display has another list");
        await hdr(say);
        await sound(say);
    }

    // What goes to the box while fn runs. It gets nothing.
    function goesOut(fn) {
        var set = M.set, sent = [];
        M.set = function (obj, prop, value) { sent.push([obj === play(), prop, value]); };
        try { fn(); } finally { M.set = set; }
        return JSON.stringify(sent);
    }
    function rowOf(card, words) { return qa(".setting-row", q(card, page())).filter(function (r) { return r.textContent.indexOf(words) === 0; })[0]; }

    async function hdr(say) {
        var row = rowOf(".ex-rp-display", "HDR"), box = q('input[type="checkbox"]', row);
        say(play(), { HasHdr: false });
        check(!shows(row), "a switch for HDR with a display that has none");
        say(play(), { HasHdr: true, UsesHdr: true });
        check(shows(row) && box.checked, "no switch for HDR, or it is off");
        var sent = goesOut(function () { B.click(box.closest("label"), "HDR"); });
        check(sent === '[[true,"UsesHdr",false]]', "HDR goes out as " + sent);
        say(play(), { UsesHdr: false });
        check(!box.checked, "HDR does not go off");
        say(play(), { HasHdr: false, UsesHdr: true });
        record(812, "A display with HDR has a switch for it, which goes to the box");
    }

    async function sound(say) {
        var card = q(".ex-rp-sound", page()), o = play().Sound;
        function option(x) { return x.textContent; }
        function words(list) { return qa("option", list).map(option).join(" | "); }
        function lines() { return qa(".part-tray > *", card).filter(shows).length; }
        say(play(), { HasDisplay: false });
        check(!shows(card), "sound settings without a display");
        say(play(), { HasDisplay: true });
        check(shows(card) && q(".ex-card-title", card).textContent === "Sound Settings", "no sound settings with a display");
        var outputs = q("select", rowOf(".ex-rp-sound", "Output Device")), channels = q("select", rowOf(".ex-rp-sound", "Channels"));
        check(words(channels) === "Automatic | Stereo | 5.1 | 7.1" && channels.selectedIndex === play().Channels, "the channels are " + words(channels));
        say(play(), { Outputs: ["Automatic", "Big TV", "Headphones"], Output: 1 });
        check(words(outputs) === "Automatic | Big TV | Headphones" && outputs.selectedIndex === 1, "the outputs are " + words(outputs));
        var sent = goesOut(function () {
            outputs.selectedIndex = 2;
            outputs.dispatchEvent(new Event("change", { bubbles: true }));
            channels.selectedIndex = 3;
            channels.dispatchEvent(new Event("change", { bubbles: true }));
        });
        check(sent === '[[true,"Output",2],[true,"Channels",3]]', "the picks go out as " + sent);
        await soon(function () { return outputs.selectedIndex === 1 && channels.selectedIndex === 0; }, "picks that the box did not take to go back");

        check(shows(q(".ex-rp-output", card)) && q(".ex-rp-output", card).textContent === "More settings show here while sound plays." && lines() === 0, "settings for no output");
        say(o, { IsKnown: true, IsStereo: true, Title: "Settings for Headphones" });
        check(q(".ex-rp-output", card).textContent === "Settings for Headphones" && lines() === 3, "headphones have " + lines() + " lines");
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "1-sound" })); await B.sleep(500); }
        say(o, { IsStereo: false });
        check(lines() === 2, "more than two channels have " + lines() + " lines");
        say(o, { IsStereo: true });

        // The lines' own controls reach this output's settings in the box, and
        // another connection reads them.
        var shape = o.Shape;
        function line(words) { return qa(".part-tray > *", card).filter(function (l) { return l.textContent.indexOf(words) === 0; })[0]; }
        async function turns(words, prop) {
            var box = q('input[type="checkbox"]', line(words)), was = shape[prop] === true;
            check(box.checked === was, words + " does not show what is set");
            for (var i = 0; i < 2; i++) {
                var wanted = i === 0 ? !was : was;
                B.click(box.closest("label"), words);
                await soon(function () { return shape[prop] === wanted && box.checked === wanted; }, words + " to go " + (wanted ? "on" : "off"));
                check((await B.fresh()).get(shape.$id, prop) === wanted, "a fresh connection reads the other value of " + words);
            }
        }
        await turns("Limiter", "LimiterEnabled");
        await turns("Parametric EQ", "EqEnabled");

        // An AutoEq profile from this computer's file goes into the same
        // settings.
        var eq = line("Parametric EQ"), ownClick = HTMLInputElement.prototype.click;
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var files = new DataTransfer(), input = this;
            files.items.add(new File(["Preamp: -3.1 dB\nFilter 1: ON PK Fc 31 Hz Gain 4.0 dB Q 0.50\nFilter 2: ON HSC Fc 8000 Hz Gain -2.5 dB Q 0.71\n"],
                "ParametricEQ.txt", { type: "text/plain" }));
            input.files = files.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
        function bands() { return (shape.EqBands || []).map(function (b) { return b && [b.Enabled, b.Type, b.FrequencyHz, b.GainDb].join(","); }).join("|"); }
        try {
            M.set(shape, "EqEnabled", true);
            await soon(function () { return shape.EqEnabled === true && eq.getAttribute("data-can-open") !== "false"; }, "the equalizer to go on");
            eq.boxFold.expand(true);
            var pick = await soon(function () { return qa(".eq-buttons > button", eq).filter(function (b) { return shows(b) && /^Import from File/.test(b.textContent); })[0]; }, "Import from File");
            B.click(pick, "Import from File");
            await soon(function () { return bands() === "true,Peaking,31,4|true,HighShelf,8000,-2.5" && Math.abs(shape.EqPreampDb + 3.1) < 0.001; }, "the file's bands and preamp");
            await soon(function () { var s = q(".eq-status", eq); return shows(s) && s.textContent.indexOf("ParametricEQ.txt") >= 0 && qa("circle.eq-handle", eq).length === 2; }, "the file's name and two points on the curve");
            check(Math.abs((await B.fresh()).get(shape.$id, "EqPreampDb") + 3.1) < 0.001, "a fresh connection reads another preamp");
            if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "2-profile" })); await B.sleep(500); }
            // At every width of the page, with its sidebar and without, the
            // bands and the buttons stand inside the card.
            for (var wide of [360, 645, 700, 905, 960, 1180]) {
                await B.viewSize(wide, 900);
                await B.sleep(250);
                var room = q(".eq-buttons", eq).parentElement.getBoundingClientRect(), past = qa(".eq-head > *, .eq-band > .eq-cell > *, .eq-buttons > *", eq).filter(shows).filter(function (e) {
                    var r = e.getBoundingClientRect();
                    return r.width > 0 && (r.right > room.right + 0.5 || r.left < room.left - 0.5);
                });
                check(room.width > 200 && !past.length, "on a page " + wide + " wide " + past.length + " parts of the equalizer run out of its card, " + Math.round(room.width) + " wide");
            }
        } finally {
            HTMLInputElement.prototype.click = ownClick;
            await B.viewSize();
            M.invoke(shape, "ResetEqCommand");
        }
        await soon(function () { return shape.EqEnabled === false && !bands() && shape.EqPreampDb === 0; }, "the equalizer's reset");
        record(812, "An AutoEq file picked on this computer fills the equalizer of the display's output, whose bands and buttons stay inside the card at every width, and its reset clears it");
        say(o, { IsKnown: false, Title: "More settings show here while sound plays." });
        check(lines() === 0, "the settings stay without an output");
        record(812, "The outputs and channels to pick from, and the equalizer, crossfeed and limiter of the one that plays, with crossfeed on two channels alone");
    }

    try {
        B.deadline(args.limitMs || 90000);
        await B.waitFor(function () { return dash() && play() && play().Words && S.extrasOffered; }, 30000, "the graph");
        await ({ alone: alone, away: away, ready: ready, display: display })[args.mode || "alone"]();
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e).replace(/[^\x20-\x7e]/g, "?");
        out.records = [];
    }
    window.open = ownOpen;
    try {
        if (made >= 0) {
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
            await soon(function () { return S.navItems().length === 0; }, "the controller's delete", 20000);
        }
        if (back.length && !args.keep) await put(dash, "EnableRemoteLink", back[0]);
    } catch (e2) { out.ok = false; out.error = (out.error || "") + " clean-up: " + String(e2 && e2.message || e2); }
    return out;
})()
