// Reads the words the box puts in place of PadForge's where PadForge's
// words call the machine a PC (model/PlatformWords.cs),
// on a box whose page is in English. The run writes nothing to
// the box.
//
// - The word script the box serves (BoxStrings, data/words.js): every
//   key the box words its own way is served with the box's words, and no
//   word it serves calls the box this PC, another PC or the other PC, or
//   gives it a PC's own.
// - The Extras catalog and each Extras page, opened from its tile's face
//   and left by its crumb, then Settings and the whole page as built by
//   then: no text, tooltip, label or placeholder there calls the box a
//   PC, shown or not. Remote Link's tile and Twitch Chat's note read the
//   box's words, and the Motion Server's hint names the address the page
//   was opened at, which pages/extras.js puts in 127.0.0.1's place.
//
// The box also speaks of a PC it is not: the one whose screen Remote Play
// shows, and the paired one a row stands for. Those sentences stand below
// word for word, so one that changes, or a new one, counts until somebody
// has read it.
//
// Two controls run beside it. A part the run puts on the page and takes
// off, with a text, a tooltip, a hint and a label that call the box a PC,
// must count four, and so must each of those sentences with one word more.
// The page's texts that name a PC the box is not, such as OBS on a PC, are
// counted and quoted, and must be more than none.
//
// Remote Link's other words come up in another run, with Remote
// Link on. The notes quote PadForge's words, with any address, link or
// number veiled.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var args = window.__boxClick || {};
    var out = B.result("model/PlatformWords.cs");
    // The keys of s_boxWords (PlatformWords.cs) that stand on the pages read
    // here or in a message of theirs. The Pair dialog's, the keyboard
    // screens' and the Falcon's are named by their own runs, and every word
    // the box serves is read below, in this list or not.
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
        "Import_Tr_RemoteTarget", "Import_Tr_MappedKeyHeldBack", "Extras_Overlays_OutputNote",
        "Extras_TouchpadOverlay_DragHint", "Extras_TouchController_NoPads",
        "Extras_TouchController_PrimaryDisplay", "Extras_TouchController_Footer", "Extras_Tile_ScreenOverlay",
        "Dashboard_ScreenOverlayDescription", "Extras_ScreenOverlay_Footer",
        "KeyboardScreen_Hint_Picture_Overlay", "Extras_Crosshair_Description", "Extras_Crosshair_Footer",
        "Extras_Magnifier_Footer", "Plugins_Replay_Note", "Profile_GameLook_NoPicture",
        "Pad_Kbm_Device_Keyboard_Tooltip", "Pad_Kbm_Device_Mouse_Tooltip", "Review_SaveAndPost_Line",
        "Workshop_ErrorBody", "Workshop_LegacyBody", "Update_NoBuildForThisPc", "RemoteLink_StatusWrongMachine",
        "Dashboard_HeadTrackingFooter", "Dashboard_HeadTrackingDesc", "Dashboard_HeadTrackingEnable_Tooltip",
        "Extras_PageLine_HeadTracking", "Extras_Tile_HeadTracking", "Dashboard_GameTelemetryDescription",
        "Mapping_AxisRelative_Tooltip"
    ];
    var R = String.fromCharCode(0x2019);
    var NAMED = /\b(this|another|other)\s+PC\b/i;
    var start = location.hash, fails = [];

    // What the box says of a PC that it is not, word for word. A PC's picture
    // is the one Remote Play brings to the box's own display, and this PC is
    // the paired one whose row the words stand on.
    var OF_ANOTHER = [
        "Watch and play a paired PC" + R + "s games here or on this device" + R + "s own display.",
        "Shows PadForge and a paired PC" + R + "s screen on a display connected to this device.",
        "This PC is not connected. Start PadForge there and check that Remote Link is on.",
        "Opens this PC" + R + "s screen in a new tab.",
        "Shows this PC" + R + "s screen on the display connected to this device.",
        "Stops showing this PC on the display connected to this device.",
        "The overlays show on the display connected to this device, over PadForge" + R + "s pages and over a PC" + R +
            "s picture. RivaTuner Statistics Server draws inside a game on a PC, so it is not an output here.",
        "The pad shows over a PC" + R + "s picture on this device" + R + "s own display.",
        "Crosshairs over a PC" + R + "s picture on this device" + R +
            "s own display: a cross, a circle, a dot or a picture of your own.",
        "Crosshairs show at the center of the PC" + R + "s picture. While this page is open, they also show without " +
            "a PC" + R + "s picture. A macro can show or hide a crosshair by its number.",
        "The magnifier shows over a PC" + R + "s picture on this device" + R +
            "s own display. A macro can show or hide it, or show it only while held.",
        "This device does not know where the PC" + R + "s pointer is, so Pointer is the display" + R + "s center."
    ];

    // This PC, another PC or the other PC, or a PC's own: the box named a PC.
    function callsPc(t) {
        return OF_ANOTHER.indexOf(t) < 0 && (NAMED.test(t) || t.indexOf("PC" + R + "s") >= 0 || t.indexOf("PC's") >= 0);
    }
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
        var passed = OF_ANOTHER.filter(function (t) { return !callsPc(t) && callsPc(t + " Now."); });
        expect("each sentence about another PC counts once a word is added", passed.length === OF_ANOTHER.length);

        // -- The word script --
        B.step("the word script");
        // On a page in English the script carries the box's own words alone
        // (PageWords.Make), so every word in it is read.
        var all = Object.keys(S.words);
        var missing = KEYS.filter(function (k) { return !S.words[k] || typeof S.words[k][1] !== "string"; });
        var named = all.filter(function (k) { return callsPc(String(S.words[k][1])); });
        out.notes.push(KEYS.length + " keys the box words its own way, " + (KEYS.length - missing.length) + " served, and " + named.length + " of the " + all.length + " words served calling the box a PC");
        if (missing.length) out.notes.push("not served: " + missing.join(" "));
        if (named.length) out.notes.push("calling the box a PC: " + named.join(" "));
        expect("every key served with the box's words, none calling the box a PC", !missing.length && !named.length);
        out.records.push({ line: 54, check: "the box serves its words for each of the " + KEYS.length + " keys of s_boxWords in /words.js, and none of the " + all.length + " words there calls the box this PC, another PC or the other PC" });

        // -- Extras --
        B.step("the Extras catalog");
        location.hash = "#/extras";
        var catalog = function () { return q("#page-extras .ex-catalog"); };
        // PadForge's tiles in its order (ExtrasPage.xaml), without Game Mods,
        // whose games run on a PC. Automation's tile stands only where the
        // box offers outside programs.
        var PAGES = ["WebController", "RemotePlay", "HeadTracking", "GameTelemetry", "TwitchChat", "RemoteLink", "MotionServer",
            "Overlays", "TouchpadOverlay", "TouchController", "ScreenOverlay", "Crosshair", "Magnifier", "Automation", "Plugins"]
            .filter(function (k) { return k !== "Automation" || window.BoxShell.outsidePrograms(); });
        await B.waitFor(function () { return shows(catalog()) && qa("#page-extras .ex-tile").length > 0; }, 20000, "the Extras catalog");
        var tiles = qa("#page-extras .ex-tile").map(function (el) { return el.getAttribute("data-key"); });
        if (tiles.join(" ") !== PAGES.join(" ")) throw new Error("the catalog's tiles are " + tiles.join(" ") + ", not " + PAGES.join(" "));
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
