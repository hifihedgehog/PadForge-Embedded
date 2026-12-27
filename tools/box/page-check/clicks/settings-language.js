// Checks the Settings page's Language card (Views/SettingsPage.xaml 326-377,
// pages/settings.js) on a box: its title and tooltip, the row's label, the
// list of LanguageCatalog's languages, each under its own name, and a pick,
// which the box puts on at once (SettingsViewModel.cs 102-119). The run
// picks German through the list, then reads the box's own words in German
// on a fresh connection and /words.js serving PadForge's German words for
// the page's tables (model/PageWords.cs).
//
// A pick loads the page again in the new language (shell/shell.js,
// languageChanged), which would end this run, so the run marks German as
// tried first and this page stays in English. A frame loads the page again
// and is read instead: its card, group and navigation words, and a count
// of its shown words that are PadForge's English for a name the German
// translation words otherwise. Then the row's reset puts back the language
// the box started in (SettingResetCommands.cs 95-99), and the frame loads
// again in English. The clean-up puts back the language and the group the
// box held and removes the frame. The notes give PadForge's words, counts
// and culture names only.
//
// With "tag" in --set the run picks that language in place of German and
// reads its words from /words.js, and proves nothing on its own: it checks
// a right-to-left language's mirrored pane (UiLanguage.cs 32-35) and
// Galactic Basic's Aurebesh face (UiLanguage.cs 144-168), and its notes say
// what the frame showed.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Language: "Language",                                   // 1425
        LanguageDesc: "Choose your preferred display language.", // 1426
        Settings: "Settings",                                   // 1088
        General: "General",                                     // 1089
        Home: "Home"                                            // 332
    };
    // And the German ones (Strings.de.resx at bb59658c8, line by key).
    var DE = {
        Language: "Sprache",                                    // 969
        Settings: "Einstellungen",                              // 634
        General: "Allgemein",                                   // 635
        Home: "Startseite"                                      // 321
    };
    // The group buttons in their order, Drivers left out (pages/settings.js).
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    var TRIED = "padforge-language-load";
    var TAG = typeof args.tag === "string" && args.tag ? args.tag : "de", GERMAN = TAG === "de";

    var s0 = null, g0 = null, ownSet = null, frame = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? JSON.stringify(v) : String(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function panel(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function button(key, doc) { return qa(".st-group-list .st-group-button", doc)[GROUPS.indexOf(key)]; }
    function card(title, doc) { return q('.st-card[data-card="' + title + '"]', doc); }
    function select(doc) { var c = card(W.Language, doc); return c && q("select.st-language-list", c); }
    function resetOf() { return q('button[data-setting-label="' + W.Language + '"]'); }
    function row(tag) { return list(vm().AvailableLanguages).filter(function (l) { return l && l.Tag === tag; })[0]; }

    // The box's value of a member after a write: the page's model first,
    // then a fresh connection.
    async function boxReads(prop, want, what) {
        await B.waitFor(function () { return vm()[prop] === want; }, 10000, prop + " " + text(want) + " on the page's model " + what);
        var f = await B.fresh();
        var got = f.get(vm().$id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + text(got) + ", not " + text(want) + ", " + what);
        return f;
    }

    // /words.js as the box serves it now.
    async function served() {
        var r = await fetch("/words.js", { cache: "no-store", credentials: "same-origin" });
        if (r.status !== 200) throw new Error("/words.js answers " + r.status);
        var body = await r.text(), head = "window.BoxStrings = ";
        if (body.indexOf(head) !== 0) throw new Error("/words.js does not set BoxStrings");
        return JSON.parse(body.slice(head.length).replace(/;\s*$/, ""));
    }

    // The frame's shown words that are the English of a name the language
    // words otherwise, and no word of the language as well (German writes
    // Profiles as Profile): the count, and the first few names.
    function untranslated(doc, words) {
        var byMark = {}, own = {}, keys = Object.keys(words.words), hits = [], seen = 0;
        keys.forEach(function (k) { byMark[words.words[k][0]] = k; own[words.words[k][1]] = true; });
        var walk = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
        for (var n = walk.nextNode(); n; n = walk.nextNode()) {
            var t = n.nodeValue.trim(), el = n.parentElement;
            if (!t || !el || !el.getClientRects().length || el.closest("[hidden]")) continue;
            // A theme's name is the box's own word, in the box's language and not the frame's (GalleryTile.Name, model/ThemeGallery.cs).
            if (el.closest(".tg-name")) continue;
            // The keyboard drawn for a picked one has the same key caps in every
            // language (BuildLayout, DevicesViewModel.cs 1747-1856).
            if (el.closest(".dv-key")) continue;
            seen++;
            var k = own[t] ? null : byMark[window.BoxWords.mark(t)];
            if (k && hits.indexOf(k) < 0) hits.push(k + " in " + where(el));
        }
        return { seen: seen, hits: hits };
    }

    // Where a word stands: its element's classes and its nearest parent
    // with an id.
    function where(el) {
        var at = el.closest("[id]");
        return (el.className && typeof el.className === "string" ? "." + el.className.trim().split(/\s+/).join(".") : el.tagName.toLowerCase())
            + (at ? " under #" + at.id : "");
    }

    function frameWords() {
        var w = frame && frame.contentWindow;
        return w && w.BoxWords && w.BoxWords.language;
    }

    try {
        B.deadline(150000);
        location.hash = "#/settings";
        var s = await B.waitFor(function () { return vm(); }, 20000, "Main.Settings");
        await B.waitFor(function () { return select() && select().boxCombo; }, 8000, "the Language card's list");
        ownSet = M.set;
        s0 = s.SelectedLanguage;
        g0 = s.SelectedSettingsGroup;
        if (s.SettingsSearchText) throw new Error("the box holds search words, so a row may be filtered out");
        if (typeof s0 !== "string" || !s0) throw new Error("SelectedLanguage is not a culture name on the box");
        if (window.BoxWords.language.culture !== s0) throw new Error("the page loaded in " + window.BoxWords.language.culture + " while the box is in " + s0);

        // -- The card, read only --
        var c = card(W.Language), title = q(".st-card-title", c), sel = select();
        if (c.getAttribute("data-terms") !== W.LanguageDesc) throw new Error("the card's Terms are not the language's description");
        if (!title || title.textContent !== W.Language || title.title !== W.LanguageDesc) throw new Error("the card's title is not Language tipped with its description");
        var label = q(".st-label", c);
        if (!label || label.textContent !== W.Language) throw new Error("the row's label is not Language");
        var langs = list(s.AvailableLanguages);
        if (!langs.length || sel.options.length !== langs.length) throw new Error("the list holds " + sel.options.length + " items for " + langs.length + " languages");
        var wrong = langs.filter(function (l, i) { return sel.options[i].textContent !== l.NativeName; }).length;
        if (wrong) throw new Error(wrong + " items do not read their language's own name");
        var own = langs.filter(function (l) { return l.Culture === s0; })[0];
        if (!own || B.comboShows(sel).indexOf(own.NativeName) !== 0) throw new Error("the closed list does not show the box's language");
        if (!resetOf()) throw new Error("the row has no reset");
        var de = row(TAG), english = row("en-US");
        if (!de || !english) throw new Error("the catalog has no " + TAG + " or American English row");
        out.notes.push("read only: the card's title, tooltip and label, " + langs.length + " languages each under its own name, the box in "
            + s0 + ", " + TAG + " listed as " + text(de.NativeName) + " beside " + text(de.EnglishNameIfDifferent));
        if (s0 !== english.Culture) throw new Error("the box is in " + s0 + ", and the run starts it in American English");

        // -- German --
        if (panel("General").hidden) {
            B.click(button("General"), "General's button");
            await boxReads("SelectedSettingsGroup", "General", "after General's button");
        }
        sessionStorage.setItem(TRIED, de.Culture);
        await B.comboPick(sel, function (o) { return o.textContent === de.NativeName; }, "the Language list");
        var f1 = await boxReads("SelectedLanguage", de.Culture, "after picking " + TAG);
        var words = await served();
        // A word as the language has it: PadForge's German for German, else
        // what /words.js gives, else the English.
        var wordOf = function (key, en, deText) {
            if (GERMAN) return deText;
            var w = words.words[key];
            return w ? w[1] : en;
        };
        var rtl = de.IsRightToLeft === true, aurebesh = de.IsAurebesh === true;
        if (f1.get(vm().$id, "Title") !== wordOf("Settings_Title", W.Settings, DE.Settings)) throw new Error("the box's Settings title reads " + text(f1.get(vm().$id, "Title")) + " in " + TAG);
        var sw = words.words.Settings_Title;
        if (words.tag !== TAG || words.culture !== de.Culture || words.dir !== (rtl ? "rtl" : "ltr") || words.aurebesh !== aurebesh)
            throw new Error("/words.js names " + [words.tag, words.culture, words.dir, words.aurebesh].join(" "));
        if (GERMAN && (!sw || sw[1] !== DE.Settings || sw[0] !== window.BoxWords.mark(W.Settings))) throw new Error("/words.js gives Settings_Title as " + text(sw && sw.join(" ")));
        out.notes.push("/words.js gives " + Object.keys(words.words).length + " words in " + TAG + ", " + words.dir + (aurebesh ? ", in Aurebesh" : ""));
        var proved = "The Language row: the list's pick of German sets SelectedLanguage de, read on a fresh connection, where the "
            + "Settings view model's Title reads Einstellungen, and /words.js gives the page " + Object.keys(words.words).length
            + " German words, Settings_Title's marked with the English Settings. ";

        // -- The page loaded again, in a frame --
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:900px;border:0;z-index:100000;background:#000";
        frame.src = "/" + "#/settings";
        document.body.appendChild(frame);
        await B.waitFor(function () { var l = frameWords(); return l && l.culture === de.Culture; }, 20000, "the frame's page in " + TAG);
        var fd = frame.contentDocument, title2 = wordOf("Settings_Language", W.Language, DE.Language);
        await B.waitFor(function () { return card(title2, fd); }, 20000, "the frame's Language card in " + TAG);
        var ft = q(".st-card-title", card(title2, fd));
        if (!ft || ft.textContent !== title2) throw new Error("the frame's card title reads " + text(ft && ft.textContent));
        var gb = q(".st-group-words", button("General", fd));
        if (!gb || gb.textContent !== wordOf("Settings_Group_General", W.General, DE.General)) throw new Error("the frame's General button reads " + text(gb && gb.textContent));
        var navHome = q('.nav-item[data-page="home"] .nav-text', fd);
        if (!navHome || navHome.textContent !== wordOf("Home_Title", W.Home, DE.Home)) throw new Error("the frame's Home item reads " + text(navHome && navHome.textContent));
        if (fd.documentElement.lang !== TAG || fd.documentElement.dir !== (rtl ? "rtl" : "ltr")) throw new Error("the frame's page is declared " + fd.documentElement.lang + " " + fd.documentElement.dir);
        // Right to left, the window mirrors its panels, so the pane stands
        // at the right.
        var pr = fd.getElementById("pane").getBoundingClientRect(), wr = fd.getElementById("frame").getBoundingClientRect();
        var paneRight = pr.left > wr.left + wr.width / 2;
        if (paneRight !== rtl) throw new Error("the frame's pane stands at the " + (paneRight ? "right" : "left") + " in " + TAG);
        if (aurebesh) {
            if (!fd.documentElement.classList.contains("aurebesh")) throw new Error("the frame's page is not marked for Aurebesh");
            await fd.fonts.ready;
            var face = null;
            fd.fonts.forEach(function (f) { if (f.family.replace(/"/g, "") === "Aurebesh") face = f; });
            if (!face || face.status !== "loaded") throw new Error("the Aurebesh face is " + (face ? face.status : "not in the frame"));
            var body = frame.contentWindow.getComputedStyle(fd.body).fontFamily;
            if (body.indexOf("Aurebesh") < 0) throw new Error("the frame's body is drawn in " + body);
            out.notes.push("the frame's body is drawn in Aurebesh, its face loaded");
        }
        out.notes.push("the frame's page is declared " + TAG + " " + fd.documentElement.dir + " with its pane at the " + (paneRight ? "right" : "left"));
        await B.sleep(1500);
        var left = untranslated(fd, words);
        out.notes.push("the frame's Settings page shows " + left.seen + " words, " + left.hits.length + " of them PadForge's English for a name "
            + TAG + " words otherwise" + (left.hits.length ? ": " + left.hits.slice(0, 12).join(", ") : ""));
        if (left.hits.length) throw new Error("the frame's Settings page shows English words " + TAG + " has");
        // And the other pages.
        var ROUTES = ["#/home", "#/devices", "#/profiles", "#/extras", "#/about", "#/pad/1"];
        for (var ri = 0; ri < ROUTES.length; ri++) {
            B.step("the frame's " + ROUTES[ri]);
            frame.contentWindow.location.hash = ROUTES[ri];
            await B.sleep(2500);
            var lr = untranslated(frame.contentDocument, words);
            out.notes.push("the frame's " + ROUTES[ri] + " shows " + lr.seen + " words, " + lr.hits.length + " English"
                + (lr.hits.length ? ": " + lr.hits.slice(0, 15).join(", ") : ""));
            if (lr.hits.length) throw new Error("the frame's " + ROUTES[ri] + " shows English words " + TAG + " has");
        }
        frame.contentWindow.location.hash = "#/settings";
        await B.waitFor(function () { return card(title2, frame.contentDocument); }, 20000, "the frame's Settings page again");
        proved += "The page loaded again in German shows the card's title Sprache, the General group's button Allgemein and the Home "
            + "item Startseite, declared de, left to right, with no English word German has on Settings, Home, Devices, Profiles, Extras, "
            + "About and the controller page. ";

        // -- The reset --
        B.click(resetOf(), "the Language row's reset");
        var f2 = await boxReads("SelectedLanguage", english.Culture, "after the reset");
        if (f2.get(vm().$id, "Title") !== W.Settings) throw new Error("the box's Settings title reads " + text(f2.get(vm().$id, "Title")) + " after the reset");
        await B.waitFor(function () { var l = frameWords(); return l && l.culture === english.Culture; }, 20000, "the frame's page loaded again in English");
        await B.waitFor(function () { return card(W.Language, frame.contentDocument); }, 20000, "the frame's Language card in English");
        // In English /words.js holds the box's own words alone
        // (PlatformWords.BoxWord), which this page loaded with.
        var back = await served(), own = window.BoxStrings.words;
        if (back.culture !== english.Culture || JSON.stringify(back.words) !== JSON.stringify(own)) throw new Error("/words.js after the reset names " + back.culture + " with " + Object.keys(back.words).length + " words, where the page loaded with " + Object.keys(own).length);
        proved += "The reset sends ResetSettingCommand SelectedLanguage: SelectedLanguage en-US and the Title Settings, read on a fresh "
            + "connection, /words.js with the box's own words alone, and the page loaded again in English";
        if (GERMAN) out.records.push({ line: 334, check: proved });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (frame) { frame.remove(); frame = null; }
            try { sessionStorage.removeItem(TRIED); } catch (e) { }
            if (s0 && vm()) {
                var put = [];
                if (vm().SelectedLanguage !== s0) {
                    put.push("SelectedLanguage");
                    sessionStorage.setItem(TRIED, s0);
                    M.invoke(vm(), "ResetSettingCommand", "SelectedLanguage");
                }
                if (typeof g0 === "string" && g0 && vm().SelectedSettingsGroup !== g0) { put.push("SelectedSettingsGroup"); ownSet.call(M, vm(), "SelectedSettingsGroup", g0); }
                await B.sleep(1500);
                var f3 = await B.fresh(), id = vm().$id, still = [];
                if (f3.get(id, "SelectedLanguage") !== s0) still.push("SelectedLanguage");
                if (g0 && f3.get(id, "SelectedSettingsGroup") !== g0) still.push("SelectedSettingsGroup");
                try { sessionStorage.removeItem(TRIED); } catch (e) { }
                out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                    + (still.length ? "these still changed: " + still.join(", ") : "every start value"));
                if (still.length) throw new Error("the clean-up left " + still.join(", ") + " changed");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
