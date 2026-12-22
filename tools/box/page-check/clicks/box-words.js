// Reads the words the box puts in place of PadForge's where PadForge's
// words call the machine a PC (model/PlatformWords.cs),
// on a box whose page is in English. The run writes nothing to
// the box.
//
// - The word script the box serves (BoxStrings, data/words.js): every
//   key the box words its own way is served with the box's words, and
//   none of them calls the box this PC, another PC or the other PC, or
//   gives it a PC's own.
// - The Extras catalog and each Extras page, opened from its tile's face
//   and left by its crumb, then Settings and the whole page as built by
//   then: no text, tooltip, label or placeholder there calls the box a
//   PC, shown or not. Remote Link's tile and Twitch Chat's note read the
//   box's words, and the Motion Server's hint names the address the page
//   was opened at, which pages/extras.js puts in 127.0.0.1's place.
//
// Two controls run beside it. A part the run puts on the page and takes
// off, with a text, a tooltip, a hint and a label that call the box a PC,
// must count four. The page's texts that name a PC the box is not, such
// as OBS on a PC, are counted and quoted, and must be more than none.
//
// Remote Link's other words come up in another run, with Remote
// Link on. The notes quote PadForge's words, with any address, link or
// number veiled.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var args = window.__boxClick || {};
    var out = B.result("model/PlatformWords.cs");
    // The keys of s_boxWords (PlatformWords.cs 65-220) but the Pair dialog's,
    // the keyboard screens' and the Falcon's, which their own runs read.
    var KEYS = [
        "Settings_PollingRateTooltip_Format", "Settings_PollingPickedTag", "Settings_PollingPickedAuto",
        "Settings_PollingPickedAutoOther_Format", "Settings_PollingPickedAgain",
        "Settings_PollingPickedAgainOther_Format", "Settings_PollingNoPick", "Settings_PollingPicking",
        "Settings_PollingPickNow", "Settings_PollingPickHow_Format", "Settings_PollingPickHow_One_Format",
        "Settings_PollingPickAtStart", "Settings_PollingPickNoneFits", "Extras_StatusHint_GameTelemetry",
        "Dashboard_GameTelemetryFooter", "Dashboard_GameTelemetryForwardPort_Tooltip",
        "Extras_StatusHint_MotionServer", "Extras_WebController_Step1", "Dashboard_WebPlainLocalOnly",
        "Dashboard_WebPlainLocalOnlyHint", "Dashboard_RemoteLinkFooter", "RemoteLink_ConsentWarning",
        "RemoteLink_IdentityDescription", "RemoteLink_IdentityModeSecure", "RemoteLink_IdentityHintSecure",
        "RemoteLink_PasswordSetPrompt", "Dashboard_RemoteLinkMyCode", "RemoteLink_SharedFromThisPc",
        "RemoteLink_AssignmentPermissionDescription", "RemoteLink_AssignmentDenied", "RemoteLink_NatNoPublic",
        "Review_Lead", "Review_Scrub_Format", "Review_Scrub_Found_Format", "Review_Scrub_FoundOne",
        "Settings_RecordProblem_Refused", "PickSound_Subtitle", "Dashboard_TwitchChatDisplayOff",
        "Dashboard_RemoteLinkDescription", "Extras_Tile_RemoteLink", "Extras_RemoteLink_PairAnother",
        "Extras_RemoteLink_PairHowTo", "RemoteLink_PairTitle", "Extras_RemoteLink_NoPaired",
        "Extras_RemoteLink_NoNearby", "RemoteLink_PairedPeers", "RemoteLink_PairedPeersDescription",
        "RemoteLink_DefaultPeerName", "RemoteLink_AssignmentDescription", "RemoteLink_AssignmentStale",
        "RemoteLink_AssignmentTimeout", "RemoteLink_AssignmentNoSlots", "RemoteLink_AssignmentBusy",
        "Import_Tr_RemoteTarget"
    ];
    var R = String.fromCharCode(0x2019);
    var NAMED = /\b(this|another|other)\s+PC\b/i;
    var start = location.hash, fails = [];

    // This PC, another PC or the other PC, or a PC's own: the box named a PC.
    function callsPc(t) { return NAMED.test(t) || t.indexOf("PC" + R + "s") >= 0 || t.indexOf("PC's") >= 0; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function veil(t) {
        return t.replace(/https?:\/\/\S+/g, "LINK").replace(/(\d{1,3}\.){3}\d{1,3}/g, "ADDR").replace(/\d{3,}/g, "N");
    }
    // Every text a part holds, shown or not: its text, and the tooltip,
    // label and placeholder a person reads on it.
    function texts(root) {
        var all = [], walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        for (var n = walk.nextNode(); n; n = walk.nextNode()) {
            var t = n.nodeValue.trim(), p = n.parentElement;
            if (t && p && !p.closest("script, style")) all.push({ t: t, shown: shows(p) });
        }
        [root].concat(qa("*", root)).forEach(function (el) {
            ["title", "data-tip", "aria-label", "placeholder"].forEach(function (a) {
                var v = el.getAttribute(a);
                if (v && v.trim()) all.push({ t: v.trim(), shown: shows(el), attr: a });
            });
        });
        return all;
    }
    function holds(root, words) { return !!root && texts(root).some(function (x) { return x.t === words; }); }
    function scan(where, root) {
        var all = texts(root), hits = all.filter(function (x) { return callsPc(x.t); });
        out.notes.push(where + ": " + all.length + " texts, " + hits.length + " calling the box a PC");
        hits.forEach(function (h) { out.notes.push("  " + (h.shown ? "shown" : "not shown") + (h.attr ? ", " + h.attr : "") + ": " + veil(h.t)); });
        return hits.length;
    }
    function expect(what, ok) {
        out.notes.push(what + ": " + ok);
        if (!ok) fails.push(what);
    }

    try {
        if (!B) throw new Error("the kit is missing");
        B.deadline(args.limitMs || 240000);
        var S = await B.waitFor(function () { var s = window.BoxStrings; return s && s.words && s; }, 20000, "the box's word script");
        out.notes.push("the page's language: " + S.tag + ", " + S.dir);
        if (String(S.tag).indexOf("en") !== 0) throw new Error("the run reads the box's English words");

        // -- The control --
        B.step("the control");
        var planted = document.createElement("div");
        planted.textContent = "Pick for this PC";
        planted.setAttribute("title", "Pair with Another PC?");
        planted.setAttribute("data-tip", "on the other PC");
        planted.setAttribute("aria-label", "This PC" + R + "s Code");
        document.body.appendChild(planted);
        var caught = scan("the control", planted);
        planted.remove();
        expect("the control counts four", caught === 4);

        // -- The word script --
        B.step("the word script");
        var missing = [], named = [];
        KEYS.forEach(function (k) {
            var w = S.words[k];
            if (!w || typeof w[1] !== "string") missing.push(k);
            else if (callsPc(w[1])) named.push(k);
        });
        out.notes.push(KEYS.length + " keys the box words its own way, " + (KEYS.length - missing.length) + " served, " + named.length + " calling the box a PC");
        if (missing.length) out.notes.push("not served: " + missing.join(" "));
        if (named.length) out.notes.push("calling the box a PC: " + named.join(" "));
        expect("every key served with the box's words, none calling the box a PC", !missing.length && !named.length);
        out.records.push({ line: 54, check: "the box serves its words for each of the " + KEYS.length + " keys of s_boxWords in /words.js, and none calls the box this PC, another PC or the other PC" });

        // -- Extras --
        B.step("the Extras catalog");
        location.hash = "#/extras";
        var catalog = function () { return q("#page-extras .ex-catalog"); };
        // Automation's tile stands only where the box offers outside programs.
        var PAGES = ["WebController", "HeadTracking", "GameTelemetry", "TwitchChat", "RemoteLink", "MotionServer", "Automation", "Plugins"]
            .filter(function (k) { return k !== "Automation" || window.BoxShell.outsidePrograms(); });
        await B.waitFor(function () { return shows(catalog()) && qa("#page-extras .ex-tile").length === PAGES.length; }, 20000, "the Extras catalog");
        await B.sleep(800);
        scan("the Extras catalog", catalog());
        expect("Remote Link's tile reads the box's words", holds(q('#page-extras .ex-tile[data-key="RemoteLink"]'), "Drive the virtual controllers on another device."));
        for (var i = 0; i < PAGES.length; i++) {
            var key = PAGES[i];
            B.step(key + "'s page");
            var page = function () { return q('#page-extras .ex-extra-page[data-key="' + key + '"]'); };
            B.click(q('#page-extras .ex-tile[data-key="' + key + '"] .ex-open'), key + "'s tile");
            await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 8000, key + "'s page");
            await B.sleep(800);
            scan(key + "'s page", page());
            if (key === "TwitchChat")
                expect("Twitch Chat's note reads the box's words", holds(page(), "The picture needs the Web Controller and its plain HTTP address. " +
                    "Turn on Also Serve Plain HTTP on the Web Controller page, under More. For OBS on a PC, leave This Device Only off."));
            if (key === "MotionServer")
                expect("the Motion Server's hint names the page's own address", holds(page(), "In an emulator, add a motion source at " + location.hostname + " and this port."));
            B.click(q(".ex-crumb-link", page()), key + "'s crumb");
            await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 8000, "the catalog after " + key + "'s page");
        }
        out.records.push({ line: 75, check: "the Extras catalog and its " + PAGES.length + " pages hold no text, tooltip, label or placeholder calling the box a PC, Remote Link's tile and Twitch Chat's note read the box's words, and the Motion Server's hint names the address the page was opened at" });

        // -- Settings, then the whole page --
        B.step("Settings");
        location.hash = "#/settings";
        await B.waitFor(function () { return shows(q("#page-settings")); }, 15000, "Settings");
        await B.sleep(1500);
        scan("Settings", q("#page-settings"));
        B.step("the whole page");
        var left = scan("the whole page as built", document.body);
        expect("no text on the page calls the box a PC", left === 0);
        var others = {};
        texts(document.body).forEach(function (x) { if (/\bPCs?\b/.test(x.t) && !callsPc(x.t)) others[veil(x.t)] = true; });
        var list = Object.keys(others);
        out.notes.push(list.length + " texts name a PC the box is not");
        list.forEach(function (t) { out.notes.push("  " + t); });
        expect("the page's texts that name a PC are read", list.length > 0);
        out.records.push({ line: 127, check: "Settings and the whole page as built by then hold no text, tooltip, label or placeholder calling the box a PC" });
        if (fails.length) throw new Error("not as the box words it: " + fails.join(", "));
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try { if (location.hash !== start) location.hash = start; await B.sleep(500); } catch (e1) { }
    }
    return out;
})()
