// About, from PadForge's Views/AboutPage.xaml with AboutPage.xaml.cs and
// Common/TextMatch.cs (bb59658c8). Line numbers are AboutPage.xaml's unless
// a file is named.
//
// The page, top to bottom: the app card (71-119), An Invitation (121-141),
// Built With (157-1782) and License (1784-1794). The app card gives the
// padforge's name where PadForge gives its own, beside the version (83-86),
// over the subtitle alone, as AboutSubLine reads before any update
// check (SettingsViewModel.cs 1188-1202), since the box has no updater.
// PadForge's mark (80-82), its four buttons (103-117) and its Overview card
// (143-156) are left out.
//
// Where the state comes from:
//   The version is the box's Settings model (data/model.js), as MainWindow
//   sets it while its window loads (MainWindow.xaml.cs 3514-3515):
//   VersionNumber beside the name and ApplicationVersion as the name line's
//   tooltip (85-86). Both are empty until the box has sent them.
//   The credits are the entries of /notices.html, the page's one record of
//   them. Each <h2> there is a credit: its text the name, the first <p>
//   after it the description, and its data-license the chip's words, with
//   no chip where it has none. The page fetches the file when it shows,
//   until a fetch succeeds, and Built With and License wait for it.
// The page keeps the view's own state for as long as the window lives, as
// PadForge keeps its page (MainWindow.xaml 456 makes it once): the search
// field's text, whether Show All Credits opened the list (AboutPage.xaml.cs
// 28-30) and where the page was scrolled.
(function () {
    "use strict";

    var S = window.BoxShell;
    var UI = window.BoxUI;
    var Icons = window.BoxIcons;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key), and the page's where PadForge names itself.
    var W = BoxWords({
        About_Title: "About",                                    // 1429
        About_Subtitle: "Controller Mapping Utility",            // 1430
        About_BuiltWith: "Built With",                           // 1439
        About_SearchCredits: "Search credits",                   // 1440
        About_ShowAllCredits: "Show All Credits",                // 1441
        About_ShowFewerCredits: "Show Fewer Credits",            // 1442
        About_NoCreditMatch_Format: "No credit matches \u201C{0}\u201D.", // 1443
        About_License: "License",                                // 1468
        About_Testimony: "An Invitation",                        // 1512
        About_TestimonyScripture: "\u201CAnd we talk of Christ, we rejoice in Christ, we preach of Christ, we prophesy of Christ, and we write according to our prophecies, that our children may know to what source they may look for a remission of their sins.\u201D", // 1513
        About_TestimonyRef: "2 Nephi 25:26",                     // 1514
        About_TestimonyDoxology: "Glory, honor, and praise to the Lord Jesus Christ, the source of all truth and salvation, forever and ever.", // 1515
        About_TestimonyInvite: "You are warmly invited to visit ComeUntoChrist.org and learn more about Him and The Church of Jesus Christ of Latter-day Saints.", // 1516
        // Where PadForge names itself (Common_PadForge, 127), the name
        // index.html gives the page (5, 33).
        Name: "PadForge"
    });

    // AboutPage.xaml.cs 24: the rows the credits show while the list is
    // folded.
    var FIRST_CREDITS = 5;
    // AboutPage.xaml.cs 49 and 55: the invitation's one link.
    var INVITE_MARKER = "ComeUntoChrist.org";
    var INVITE_URL = "https://www.comeuntochrist.org";
    var NOTICES = "/notices.html";

    // The view's own state, kept while another page shows.
    var view = { query: "", open: false, scroll: 0 };
    // The credits, once a fetch of the notices succeeded: { title, rows }.
    var notices = null;
    // The fetch in flight, by its AbortController.
    var fetching = null;
    // The page's parts while it shows, with what to undo when it leaves.
    var mounted = null;

    function listen(m, el, type, fn, options) {
        el.addEventListener(type, fn, options);
        m.undo.push(function () { el.removeEventListener(type, fn, options); });
    }

    // Text matching as PadForge's TextMatch does it (TextMatch.cs 13-20):
    // case, accents, kana type and width set aside. CompareInfo.IndexOf has
    // no browser counterpart, so this folds both texts and compares the
    // folds: NFKD takes width apart and accents off, the marks go, the
    // letters lower, and katakana turn to hiragana. It is an approximation
    // of the culture's comparison, not the same rules.
    function fold(text) {
        return text.normalize("NFKD").replace(/\p{Mn}/gu, "").toLowerCase()
            .replace(/[\u30A1-\u30F6]/g, function (c) { return String.fromCharCode(c.charCodeAt(0) - 0x60); });
    }

    // Whether a text of the credit, its name, its description or its
    // license, holds the query (AboutPage.xaml.cs 127-143).
    function holds(credit, query) {
        var q = fold(query);
        return credit.folds.some(function (text) { return text.indexOf(q) >= 0; });
    }

    // The notices' entries as credits, in English name order: leading
    // symbols set aside, case folded, compared by code unit, the order
    // PublishedFactsTests.cs 1430-1433 keeps CreditsList in.
    function readNotices(text) {
        var doc = new DOMParser().parseFromString(text, "text/html");
        var plain = function (s) { return (s || "").replace(/\s+/g, " ").trim(); };
        var h1 = doc.querySelector("h1");
        var rows = Array.prototype.map.call(doc.querySelectorAll("h2"), function (h2, index) {
            var desc = null;
            for (var n = h2.nextElementSibling; n && n.tagName !== "H2"; n = n.nextElementSibling) {
                if (n.tagName === "P") { desc = n; break; }
            }
            var license = h2.getAttribute("data-license");
            var credit = {
                name: plain(h2.textContent),
                desc: desc ? plain(desc.textContent) : "",
                chip: license ? plain(license) : null,
                index: index
            };
            credit.order = credit.name.replace(/^[^A-Za-z0-9]+/, "").toLowerCase();
            credit.folds = [credit.name, credit.desc, credit.chip || ""].map(fold);
            return credit;
        });
        rows.sort(function (a, b) { return a.order < b.order ? -1 : a.order > b.order ? 1 : a.index - b.index; });
        return { title: h1 ? plain(h1.textContent) : "", rows: rows };
    }

    // Fetches the notices once per show until a fetch succeeds. A fetch the
    // page's leaving stopped says nothing, and one that finished after it
    // was stopped is set aside for the fetch that replaced it.
    function load() {
        if (notices || fetching) return;
        var ctl = new AbortController();
        fetching = ctl;
        fetch(NOTICES, { signal: ctl.signal })
            .then(function (r) {
                if (!r.ok) throw new Error(NOTICES + ": HTTP " + r.status);
                return r.text();
            })
            .then(function (text) {
                if (fetching !== ctl) return;
                var read = readNotices(text);
                if (!read.rows.length || !read.title) throw new Error(NOTICES + ": no heading or no entries");
                fetching = null;
                notices = read;
                if (mounted) fill(mounted);
            })
            .catch(function (e) {
                if (fetching === ctl) fetching = null;
                if (!ctl.signal.aborted && window.console) console.warn(e);
            });
    }

    // The app card (77-101): the name, a space and the version in one line
    // 22 SemiBold that wraps, the version 14 Normal in the cold color with
    // tabular numerals, over the update line 13 in the tertiary color, which
    // wraps and announces its changes. The name line's tooltip is the full
    // build line (85).
    function appCard(m) {
        var card = S.h("div", "card-border about-app");
        var text = S.h("div", "about-app-text");
        m.name = S.h("div", "about-app-name", W.Name + " ");
        m.version = S.h("span", "about-app-version");
        m.name.appendChild(m.version);
        var sub = S.h("div", "about-app-sub", W.About_Subtitle);
        sub.setAttribute("aria-live", "polite");
        text.appendChild(m.name);
        text.appendChild(sub);
        card.appendChild(text);
        showBuild(m);
        return card;
    }

    // The Settings model's version as it stands: VersionNumber as sent, and
    // ApplicationVersion as the tooltip once it holds a line.
    function showBuild(m) {
        var root = window.padforge && padforge.model && padforge.model.root();
        var settings = root && root.Main && root.Main.Settings;
        var version = settings && typeof settings.VersionNumber === "string" ? settings.VersionNumber : "";
        var line = settings && typeof settings.ApplicationVersion === "string" ? settings.ApplicationVersion : "";
        m.version.textContent = version;
        if (line) m.name.title = line;
        else m.name.removeAttribute("title");
    }

    // The version follows the Settings model the box sends, and the graph
    // that replaces it on each connection, which drops every listener
    // (data/model.js, receive).
    function follow(m, root) {
        stopFollowing(m);
        var model = window.padforge && padforge.model;
        var main = root && root.Main;
        if (model && main && main.$id !== undefined) {
            m.follows.push(model.on(main, "Settings", function () { follow(m, root); }));
            var settings = main.Settings;
            if (settings && settings.$id !== undefined)
                m.follows.push(model.on(settings, "*", function () { showBuild(m); }));
        }
        showBuild(m);
    }

    function stopFollowing(m) {
        m.follows.forEach(function (stop) { stop(); });
        m.follows = [];
    }

    // The invitation's last line with only ComeUntoChrist.org as the link,
    // or the whole sentence when the words hold no such marker
    // (AboutPage.xaml.cs 47-74). The link keeps the ember color under the
    // pointer, since its color is set on it (58). Opened apart from the
    // page, with no referrer, so the box's address stays home.
    function inviteLine(el) {
        var text = W.About_TestimonyInvite;
        var link = S.h("a", "about-link", INVITE_MARKER);
        link.href = INVITE_URL;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        var at = text.indexOf(INVITE_MARKER);
        if (at < 0) {
            link.textContent = text;
            el.appendChild(link);
            return;
        }
        if (at > 0) el.appendChild(document.createTextNode(text.slice(0, at)));
        el.appendChild(link);
        if (at + INVITE_MARKER.length < text.length) el.appendChild(document.createTextNode(text.slice(at + INVITE_MARKER.length)));
    }

    // An Invitation (125-141): the heading, the verse 14 italic, its
    // reference 12, the doxology 14 and the invitation 14.
    function invitation() {
        var card = S.h("div", "card-border about-invitation");
        card.appendChild(S.h("h2", "about-section-title", W.About_Testimony));
        card.appendChild(S.h("p", "about-verse", W.About_TestimonyScripture));
        card.appendChild(S.h("p", "about-verse-ref", W.About_TestimonyRef));
        card.appendChild(S.h("p", "about-doxology", W.About_TestimonyDoxology));
        var invite = S.h("p", "about-invite");
        inviteLine(invite);
        card.appendChild(invite);
        return card;
    }

    // The search field (Controls/SearchField.cs, Resources/Shell.xaml
    // 248-319): the magnifier 8 before an input with no chrome of its own,
    // and the placeholder under the input while it is empty. The input
    // carries the placeholder as its name. Esc in a field with text empties
    // it and goes no further.
    function searchField(m, placeholder) {
        var el = S.h("div", "about-search");
        el.appendChild(UI.strokeIcon(Icons.LINES.search, 14, 2));
        var slot = S.h("div", "about-search-slot");
        var hint = S.h("span", "about-search-hint", placeholder);
        hint.setAttribute("aria-hidden", "true");
        var input = S.h("input", "about-search-input");
        input.type = "text";
        input.autocomplete = "off";
        input.spellcheck = false;
        input.setAttribute("aria-label", placeholder);
        input.value = view.query;
        hint.hidden = view.query !== "";
        slot.appendChild(hint);
        slot.appendChild(input);
        el.appendChild(slot);

        function changed() {
            view.query = input.value;
            hint.hidden = input.value !== "";
            apply(m);
        }
        listen(m, input, "input", changed);
        listen(m, input, "keydown", function (e) {
            if (e.key === "Escape" && input.value !== "") {
                input.value = "";
                changed();
                e.preventDefault();
                e.stopPropagation();
            }
        });
        return el;
    }

    // Built With (164-1782): the heading and the search field on one line
    // that wraps (166-174), the rows, the line that says no row holds the
    // query (1767-1771) and the row of the button that opens or folds the
    // list (1774-1780). The card waits for the notices.
    function builtWith(m) {
        var card = S.h("div", "card-border about-credits");
        card.hidden = true;
        var head = S.h("div", "about-credits-head");
        head.appendChild(S.h("h2", "about-section-title about-credits-title", W.About_BuiltWith));
        head.appendChild(searchField(m, W.About_SearchCredits));
        var list = S.h("div", "about-credit-list");
        var none = S.h("div", "about-credit-row about-no-match");
        none.hidden = true;
        var noneText = S.h("div", "about-no-match-text");
        noneText.setAttribute("aria-live", "polite");
        none.appendChild(noneText);
        var moreRow = S.h("div", "about-credit-row about-more-row");
        var more = S.h("button", "ui-button quiet about-more");
        more.type = "button";
        moreRow.appendChild(more);
        listen(m, more, "click", function () {
            view.open = !view.open;
            apply(m);
        });
        card.appendChild(head);
        card.appendChild(list);
        card.appendChild(none);
        card.appendChild(moreRow);
        return { card: card, list: list, none: none, noneText: noneText, moreRow: moreRow, more: more, rows: [] };
    }

    // A credit's row (10-48): a hairline over it, 44 tall at least, 6 over
    // and under its words. The license chip is docked at the row's end
    // first, then the name, 200 wide, then the description in what is
    // left, all at the row's top. The chip stands 2 above the words' top,
    // its words centered in it.
    function creditRow(credit) {
        var row = S.h("div", "about-credit-row");
        if (credit.chip) {
            var chip = S.h("div", "about-chip");
            chip.appendChild(S.h("span", null, credit.chip));
            row.appendChild(chip);
        }
        row.appendChild(S.h("div", "about-credit-name", credit.name));
        row.appendChild(S.h("div", "about-credit-desc", credit.desc));
        return row;
    }

    // License (1784-1794): the heading over a line that links the notices,
    // drawn as the invitation's link. Its words are the notices' own
    // heading.
    function licenseCard() {
        var card = S.h("div", "card-border about-license");
        card.hidden = true;
        card.appendChild(S.h("h2", "about-section-title", W.About_License));
        var body = S.h("p", "about-license-body");
        var link = S.h("a", "about-link");
        link.href = NOTICES;
        link.target = "_blank";
        link.rel = "noopener";
        body.appendChild(link);
        card.appendChild(body);
        return { card: card, link: link };
    }

    // Draws the notices into the cards that wait for them.
    function fill(m) {
        var b = m.built;
        b.rows = notices.rows.map(function (credit) {
            var row = creditRow(credit);
            b.list.appendChild(row);
            return { el: row, credit: credit };
        });
        b.card.hidden = false;
        m.license.link.textContent = notices.title;
        m.license.card.hidden = false;
        apply(m);
    }

    // Shows the credits the field and Show All Credits ask for
    // (AboutPage.xaml.cs 104-125). With a query, every row that holds it
    // shows, the button's row hides, and a line says so when no row does.
    // Without one, the first five rows show, or every row while the list is
    // open, over the button that opens or folds it. The query is the
    // field's text trimmed. String.prototype.trim also takes U+FEFF, which
    // .NET's Trim keeps.
    function apply(m) {
        var b = m.built;
        if (!b.rows.length) return;
        var query = view.query.trim();
        var filtering = query.length > 0;
        var shown = 0;
        b.rows.forEach(function (row, i) {
            var show = filtering ? holds(row.credit, query) : view.open || i < FIRST_CREDITS;
            row.el.hidden = !show;
            if (show) shown++;
        });
        b.moreRow.hidden = filtering;
        b.more.textContent = view.open ? W.About_ShowFewerCredits : W.About_ShowAllCredits;
        var none = filtering && shown === 0;
        b.none.hidden = !none;
        b.noneText.textContent = none ? S.format(W.About_NoCreditMatch_Format, query) : "";
    }

    function mount(root) {
        var m = { root: root, undo: [], follows: [] };
        mounted = m;
        var column = S.h("div", "page-column about-column");
        column.appendChild(S.h("h1", "page-title", W.About_Title));
        column.appendChild(appCard(m));
        column.appendChild(invitation());
        m.built = builtWith(m);
        column.appendChild(m.built.card);
        m.license = licenseCard();
        column.appendChild(m.license.card);
        root.appendChild(column);
        if (window.padforge && padforge.model && padforge.model.onGraph)
            m.undo.push(padforge.model.onGraph(function (graph) { follow(m, graph); }));
        m.undo.push(function () { stopFollowing(m); });
        listen(m, root, "scroll", function () { view.scroll = root.scrollTop; }, { passive: true });
        if (notices) fill(m);
        else load();
        root.scrollTop = view.scroll;
    }

    function unmount() {
        var m = mounted;
        if (!m) return;
        mounted = null;
        if (fetching) {
            fetching.abort();
            fetching = null;
        }
        m.undo.forEach(function (undo) { undo(); });
        m.undo = [];
        while (m.root.firstChild) m.root.removeChild(m.root.firstChild);
    }

    S.page("about", {
        show: function (root) {
            unmount();
            mount(root);
        },
        hide: function () {
            unmount();
        }
    });
})();
