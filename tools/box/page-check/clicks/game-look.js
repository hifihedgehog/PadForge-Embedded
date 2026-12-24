// Checks the game's look in the profile dialog (Views/ProfileDialog.xaml
// 55-78) on a box. A profile file the run makes knows a Steam game by its
// app id, as one from the Community tab does (SettingsService.cs 9410-9431),
// and is dropped on the Profiles page. New Profile shows no look, since it
// knows no game. Wear the Game's Look asks Steam's public servers for the
// picture, so the run needs the internet. With Community Configs off the
// switch goes back and the line says why (ProfileDialog.xaml.cs 412-413).
// Save keeps the look, loading the profile puts it on, Default takes it
// off, and the reset with Save lets it go. A second profile wears a look
// whose picture is not on the box: its colors apply, and Get the Picture
// fetches it. The run clears PadForge's cache of Steam's pictures first.
// Both profiles are deleted at the end, Default is loaded and Community
// Configs goes back.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ProfileDialog.xaml");
    var NAME = "page-check look", BARE = "page-check look 2";
    var APP = 620, GAME = "Portal 2", APP2 = 400, GAME2 = "Portal";
    var EDIT = "Edit" + String.fromCharCode(0x2026), QUOTE = String.fromCharCode(0x2019);
    var FETCHING = "Getting the picture from Steam" + String.fromCharCode(0x2026);
    var OFF = "Turn on Community Configs in Settings to get the game" + QUOTE + "s picture from Steam.";
    var MISSING = "The game" + QUOTE + "s picture is not on this device.";
    var lookup = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function items() { var s = settings(); return list(s && s.ProfileItems); }
    function named(name) { return items().filter(function (p) { return p && p.Name === name; }); }
    function words(n) { return n ? n.textContent : null; }
    function shown(n) { return !!n && n.getClientRects().length > 0 && !n.closest("[hidden]"); }
    function dialog() { return document.querySelector(".pr-dialog"); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function picture() { var r = M.root(); return r && r.Look ? r.Look.Picture || null : null; }

    // A zip of one stored entry, which is what a .pfprofile is
    // (ProfileTransfer.cs 25 and 86).
    function crc(bytes) {
        var c = 0xFFFFFFFF;
        for (var i = 0; i < bytes.length; i++) {
            c ^= bytes[i];
            for (var k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1;
        }
        return (c ^ 0xFFFFFFFF) >>> 0;
    }
    function zipOf(name, text) {
        var n = new TextEncoder().encode(name), d = new TextEncoder().encode(text), sum = crc(d);
        var local = 30 + n.length + d.length, head = 46 + n.length;
        var b = new Uint8Array(local + head + 22), v = new DataView(b.buffer);
        v.setUint32(0, 0x04034B50, true); v.setUint16(4, 20, true); v.setUint32(14, sum, true);
        v.setUint32(18, d.length, true); v.setUint32(22, d.length, true); v.setUint16(26, n.length, true);
        b.set(n, 30); b.set(d, 30 + n.length);
        v.setUint32(local, 0x02014B50, true); v.setUint16(local + 4, 20, true); v.setUint16(local + 6, 20, true);
        v.setUint32(local + 16, sum, true); v.setUint32(local + 20, d.length, true); v.setUint32(local + 24, d.length, true);
        v.setUint16(local + 28, n.length, true); b.set(n, local + 46);
        var end = local + head;
        v.setUint32(end, 0x06054B50, true); v.setUint16(end + 8, 1, true); v.setUint16(end + 10, 1, true);
        v.setUint32(end + 12, head, true); v.setUint32(end + 16, local, true);
        return b;
    }
    function profileFile(name, app, game, look) {
        return zipOf("profile.xml", "<?xml version=\"1.0\" encoding=\"utf-8\"?>\n<ProfileData Id=\"0\"><Name>" + name + "</Name>"
            + (look || "") + "<SteamWorkshopSource><PublishedFileId>0</PublishedFileId><AppId>" + app + "</AppId><GameName>" + game
            + "</GameName><Title>" + name + "</Title><TimeUpdated>0</TimeUpdated></SteamWorkshopSource></ProfileData>");
    }
    async function drop(name, bytes) {
        var card = B.reachable(document.querySelector(".pr-card"), "a card");
        var dt = new DataTransfer(), r = card.getBoundingClientRect();
        dt.items.add(new File([bytes], name + ".pfprofile"));
        ["dragenter", "dragover", "drop"].forEach(function (type) {
            card.dispatchEvent(new DragEvent(type, {
                bubbles: true, cancelable: true, composed: true, dataTransfer: dt,
                clientX: r.left + r.width / 2, clientY: r.top + r.height / 2
            }));
        });
        await B.waitFor(function () { return named(name).length === 1 && cardOf(name); }, 15000, "the profile " + name + " from its file");
    }

    function cardOf(name) {
        var cards = document.querySelectorAll(".pr-card");
        for (var i = 0; i < cards.length; i++) if (words(cards[i].querySelector(".pr-name")) === name) return cards[i];
        return null;
    }
    async function menu(name, item) {
        var card = await B.waitFor(function () { return cardOf(name); }, 8000, "the card of " + name);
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
    async function edit(name) {
        await menu(name, EDIT);
        await B.waitFor(function () { var d = dialog(); return d && words(d.querySelector(".pr-dlg-title")) === "Edit Profile"; }, 8000, "the dialog of " + name);
        await B.sleep(200);
        return settings().ProfileDialog;
    }
    function foot(text) {
        var all = dialog().querySelectorAll(".pr-dlg-foot button");
        for (var i = 0; i < all.length; i++) if (words(all[i]) === text) return all[i];
        throw new Error("the foot has no " + text);
    }
    async function leave(text) {
        B.click(foot(text), text);
        await B.waitFor(function () { return !dialog(); }, 8000, "the dialog to close on " + text);
    }
    function part(sel) { return dialog().querySelector(".pr-look" + (sel ? " " + sel : "")); }
    function toggle() { return part("label.switch-check-box"); }
    function isOn() { var d = settings().ProfileDialog; return !!d && d.GameLookSwitchIsChecked === true; }
    function lineReads(text) { return shown(part(".pr-look-line")) && words(part(".pr-look-note")) === text; }
    function quiet() { return !shown(part(".pr-look-line")) && !foot("Save").disabled; }

    // Presses for the look with Community Configs on and waits for it. When
    // the picture comes from Steam, Save waits and the line says so. A
    // picture PadForge has in its cache is drawn within the press.
    async function wear(press, what, fromSteam) {
        var id = settings().ProfileDialog.$id, heard = B.tap(id, ["SaveButtonIsEnabled", "GameLookStatusText"]);
        B.click(press, what);
        if (fromSteam) await B.waitFor(function () { return heard.got.some(function (g) { return g.prop === "SaveButtonIsEnabled" && g.value === false; }); },
            5000, "Save to wait for the picture");
        await B.waitFor(function () { return isOn() && quiet(); }, 30000, "the look, the line reads " + words(part(".pr-look-note")));
        var got = heard.stop();
        if (fromSteam && !got.some(function (g) { return g.prop === "GameLookStatusText" && g.value === FETCHING; })) throw new Error("the line did not say " + FETCHING);
    }
    async function load(name) {
        var card = await B.waitFor(function () { return cardOf(name); }, 8000, "the card of " + name);
        var press = card.querySelector(".pr-load");
        B.click(B.reachable(press, "Load on " + name), "Load on " + name);
        await B.waitFor(function () { return named(name)[0].IsActive === true; }, 10000, name + " to be the active profile");
    }
    function defaultName() { return items().filter(function (p) { return p && p.IsDefault === true; })[0].Name; }
    async function remove(name) {
        await menu(name, "Delete");
        var yes = await B.waitFor(function () {
            var all = document.querySelectorAll(".cf-dialog .pr-dlg-foot button");
            for (var i = 0; i < all.length; i++) if (words(all[i]) === "Delete") return all[i];
            return null;
        }, 3000, "the confirm's Delete");
        B.click(yes, "the confirm's Delete");
        await B.waitFor(function () { return named(name).length === 0; }, 8000, "the removal of " + name);
    }
    async function served(path) {
        var r = await fetch(path, { cache: "no-store" });
        return r.ok ? (await r.arrayBuffer()).byteLength : 0;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var s = settings(); return s && Array.isArray(s.ProfileItems) && document.querySelector(".pr-new"); }, 20000, "the Profiles page");
        if (settings().ProfileDialog) throw new Error("the box has a profile dialog open before the run");
        if (named(NAME).length || named(BARE).length) throw new Error("a test profile is left from an earlier run");
        lookup = settings().EnableCommunityConfigLookup === true;
        var own = picture();

        B.step("New Profile knows no game");
        B.click(document.querySelector(".pr-new"), "New Profile");
        await B.waitFor(function () { return dialog(); }, 8000, "New Profile");
        if (shown(part())) throw new Error("New Profile offers a look");
        await leave("Cancel");

        B.step("Community Configs off");
        // The cache of Steam's pictures goes, as Settings' button has it, so
        // that the game's picture has to come from Steam.
        M.invoke(settings(), "ClearWorkshopCacheCommand");
        await B.sleep(500);
        await drop(NAME, profileFile(NAME, APP, GAME));
        M.set(settings(), "EnableCommunityConfigLookup", false);
        await B.waitFor(function () { return settings().EnableCommunityConfigLookup === false; }, 4000, "Community Configs off");
        await edit(NAME);
        if (!shown(part()) || !shown(toggle()) || isOn() || !quiet()) throw new Error("the dialog does not offer the look switched off with no line");
        B.click(toggle(), "Wear the Game" + QUOTE + "s Look");
        await B.waitFor(function () { return lineReads(OFF) && !isOn() && !foot("Save").disabled; }, 8000,
            "the switch back off with the line that names Community Configs, it reads " + words(part(".pr-look-note")));
        if (shown(part(".pr-look-get"))) throw new Error("Get the Picture shows for a look the profile does not wear");
        await leave("Cancel");

        B.step("a look, then Cancel");
        M.set(settings(), "EnableCommunityConfigLookup", true);
        await B.waitFor(function () { return settings().EnableCommunityConfigLookup === true; }, 4000, "Community Configs on");
        await edit(NAME);
        await wear(toggle(), "Wear the Game" + QUOTE + "s Look", true);
        await leave("Cancel");
        await edit(NAME);
        if (isOn()) throw new Error("Cancel kept the look");

        B.step("a look, then Save");
        await wear(toggle(), "Wear the Game" + QUOTE + "s Look");
        await leave("Save");
        await edit(NAME);
        if (!isOn() || !quiet()) throw new Error("Save did not keep the look with its picture");
        await leave("Cancel");
        if (picture() !== own) throw new Error("the look came on with its profile not loaded");

        B.step("the profile loaded, then Default");
        await load(NAME);
        await B.waitFor(function () { return picture() && picture() !== own; }, 8000, "the game's picture on the page");
        var worn = picture(), size = await served(worn);
        if (size < 20000) throw new Error("the page's picture is " + size + " bytes");
        out.notes.push("the look's picture is " + size + " bytes");
        await load(defaultName());
        await B.waitFor(function () { return picture() === own; }, 8000, "the box's own theme with Default loaded");
        await load(NAME);
        await B.waitFor(function () { return picture() === worn; }, 8000, "the same picture with the profile loaded again");

        B.step("the reset, then Save");
        await edit(NAME);
        B.click(part(".quiet-reset"), "the look's reset");
        await B.waitFor(function () { return !isOn(); }, 4000, "the switch off after its reset");
        await leave("Save");
        await B.waitFor(function () { return picture() === own; }, 8000, "the look off at once on the active profile");
        await edit(NAME);
        if (isOn()) throw new Error("the look came back after the reset and Save");
        await leave("Cancel");

        B.step("a look whose picture is not here");
        await drop(BARE, profileFile(BARE, APP2, GAME2, "<GameLook AppId=\"" + APP2 + "\" Game=\"" + GAME2
            + "\" Background=\"#101C24\" Accent=\"#3DA5FF\" Secondary=\"#7AD0F0\" Attention=\"#F0A040\" />"));
        var before = JSON.stringify(M.root().Look);
        await load(BARE);
        await B.waitFor(function () { return JSON.stringify(M.root().Look) !== before; }, 8000, "the look's colors");
        if (picture()) throw new Error("a look with no picture shows one");
        await edit(BARE);
        if (!isOn() || !lineReads(MISSING) || !shown(part(".pr-look-get")))
            throw new Error("the dialog does not say the picture is missing, the line reads " + words(part(".pr-look-note")));
        await wear(part(".pr-look-get"), "Get the Picture", true);
        await leave("Save");
        await B.waitFor(function () { return picture(); }, 8000, "the picture on the active profile after Save");
        await load(defaultName());

        out.records.push({ line: 55, check: "New Profile offers no look. A profile that knows a Steam game offers it, off with no line" });
        out.records.push({ line: 63, check: "Wear the Game's Look gets the picture from Steam while Save waits and the line says so. Cancel keeps nothing, Save keeps the look, loading the profile shows the picture, Default takes it off, and the reset with Save takes it off the active profile at once" });
        out.records.push({ line: 72, check: "With Community Configs off the switch goes back and the line names the setting. A look whose picture is missing applies its colors, says so, and Get the Picture brings it" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (dialog()) await leave("Cancel");
            if (named(NAME).length || named(BARE).length) {
                if (named(NAME)[0] && named(NAME)[0].IsActive || named(BARE)[0] && named(BARE)[0].IsActive) await load(defaultName());
                if (named(NAME).length) await remove(NAME);
                if (named(BARE).length) await remove(BARE);
            }
            if (lookup !== null) M.set(settings(), "EnableCommunityConfigLookup", lookup);
        } catch (e) {
            out.ok = false;
            out.records = [];
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
