// Checks the Settings page's Access Code card (accessCodeCard,
// pages/settings.js), the box's own: its title and its row's label, the
// page's address with the code in it, Copy Address, New Code with its line,
// and nothing else. settings-new-code.js presses New Code. The
// address is the one the box answers at /api/access-code. A browser with no
// cookie gets the page at that address and is asked for the code without
// it. The search finds the card by the word code and leaves it out for
// another word. The card goes when the box gives no address. The clean-up
// puts back the group and the words. The notes say yes or no about the
// code and never hold it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("pages/settings.js");

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Copy: "Copy Address",   // 500
        Code: "Access Code",    // 1047
        Renew: "New Code",      // 1049
        Language: "Language"    // 1425
    };
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    var g0 = null, q0 = null, copies = [];
    var ownExec = document.execCommand, ownFetch = window.fetch, clip = navigator.clipboard;
    var ownWrite = clip && clip.writeText;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function button(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function card(title) { return q('#page-settings .st-card[data-card="' + title + '"]'); }
    function search() { return q(".st-search .dv-search-input"); }
    function address() { var c = card(W.Code), a = c && q(".st-code-address", c); return a ? a.textContent : ""; }
    async function served() {
        var r = await ownFetch.call(window, "/api/access-code", { credentials: "same-origin", cache: "no-store" });
        if (r.status !== 200) throw new Error("/api/access-code answers " + r.status);
        return r.json();
    }
    // The page again, so that its cards are drawn anew.
    async function again() {
        location.hash = "#/about";
        await B.waitFor(function () { return !q("#page-settings .st-card"); }, 5000, "the Settings page to close");
        location.hash = "#/settings";
        await B.waitFor(function () { return shows(card(W.Language)); }, 10000, "the Settings page");
    }

    try {
        if (!M) throw new Error("the page's model is missing");
        B.deadline(args.limitMs || 90000);
        document.execCommand = function (cmd) {
            if (String(cmd).toLowerCase() === "copy") { var s = window.getSelection(); copies.push(s ? String(s) : ""); return true; }
            return ownExec.apply(document, arguments);
        };
        if (clip) clip.writeText = function (t) { copies.push(String(t)); return Promise.resolve(); };
        await B.waitFor(function () { return vm() && search() && card(W.Language); }, 20000, "the box's settings and the page");
        g0 = vm().SelectedSettingsGroup;
        q0 = vm().SettingsSearchText;
        if (q0) {
            M.set(vm(), "SettingsSearchText", "");
            await B.waitFor(function () { return vm().SettingsSearchText === ""; }, 5000, "the box's words to clear");
        }
        if (!shows(card(W.Language))) {
            B.click(button("General"), "the General button");
            await B.waitFor(function () { return shows(card(W.Language)); }, 5000, "the General group");
        }

        // -- What the card holds --
        B.step("the card");
        await B.waitFor(function () { return address() !== ""; }, 8000, "the address");
        var c = card(W.Code), a = await served();
        if (!shows(c)) throw new Error("the card does not show");
        if (q(".st-card-title", c).textContent !== W.Code || q(".st-label", c).textContent !== W.Code)
            throw new Error("the card's title or its row's label is not " + W.Code);
        if (!/^(\d{6}|\d{8})$/.test(a.code)) throw new Error("the box's code is not six or eight digits");
        if (address() !== a.address) throw new Error("the address differs from the box's");
        var u = new URL(address());
        if (u.protocol !== "http:" || u.pathname !== "/" || u.search !== "?code=" + a.code || !u.port)
            throw new Error("the address is not the page's with the code");
        if (q(".st-code-address", c).dir !== "ltr") throw new Error("the address does not read left to right");
        var buttons = qa("button, input, select", c);
        if (buttons.map(function (b) { return b.textContent; }).join() !== W.Copy + "," + W.Renew)
            throw new Error("the card's controls are not " + W.Copy + " and " + W.Renew);
        if (!a.hint || q(".st-pick-note", c).textContent !== a.hint) throw new Error("the line under New Code is not the box's");
        var ids = qa("#page-settings .st-group .st-card").map(function (x) { return x.getAttribute("data-card"); });
        if (ids[ids.indexOf(W.Code) - 1] !== W.Language) throw new Error("the card does not follow Language");
        out.notes.push("the card follows Language and holds the address the box answers, port " + u.port + ", the code in it, Copy Address, and New Code with its line");

        // -- Copy Address --
        B.step("Copy Address");
        B.click(buttons[0], W.Copy);
        await B.waitFor(function () { return copies.length > 0; }, 3000, "Copy Address to put the address on the clipboard");
        if (copies.length !== 1 || copies[0] !== a.address) throw new Error("Copy Address put other text on the clipboard");
        out.notes.push("Copy Address put the address on this computer's clipboard, once");

        // -- Another browser --
        B.step("a browser with no cookie");
        var plain = await ownFetch.call(window, "/", { credentials: "omit", cache: "no-store" });
        var given = await ownFetch.call(window, u.pathname + u.search, { credentials: "omit", cache: "no-store" });
        var page = await given.text();
        if (plain.status !== 401) throw new Error("the plain address answers " + plain.status + " with no cookie");
        if (given.status !== 200 || page.indexOf("<title>PadForge</title>") < 0) throw new Error("the address answers " + given.status + " with no cookie");
        out.notes.push("with no cookie the plain address answers 401 and the row's address the page");

        // -- The search --
        B.step("the search");
        await B.typeLive(search(), "code", "the search box", 40);
        await B.waitFor(function () { return vm().SettingsSearchText === "code" && shows(card(W.Code)) && !shows(card(W.Language)); }, 5000,
            "the search for code to show the card");
        if (!(await B.press(search(), "Escape", "the search box"))) throw new Error("Escape in the search box was not taken");
        await B.waitFor(function () { return vm().SettingsSearchText === "" && shows(card(W.Language)); }, 5000, "the search to end");
        await B.typeLive(search(), "language", "the search box", 40);
        await B.waitFor(function () { return vm().SettingsSearchText === "language" && shows(card(W.Language)) && !shows(card(W.Code)); }, 5000,
            "the search for language to leave the card out");
        if (!(await B.press(search(), "Escape", "the search box"))) throw new Error("Escape in the search box was not taken");
        await B.waitFor(function () { return vm().SettingsSearchText === "" && shows(card(W.Code)); }, 5000, "the search to end again");
        out.notes.push("the search for code shows the card, and one for language leaves it out");

        // -- A box that gives no address --
        B.step("no address");
        window.fetch = function (what) {
            return what === "/api/access-code" ? Promise.resolve(new Response("", { status: 404 })) : ownFetch.apply(window, arguments);
        };
        await again();
        await B.waitFor(function () { return !card(W.Code); }, 5000, "the card to go");
        window.fetch = ownFetch;
        await again();
        await B.waitFor(function () { return address() === a.address; }, 8000, "the card back");
        out.notes.push("the card goes when the box gives no address and comes back with one");
        // The line is the record's key (BOX_ONLY).
        out.records.push({ file: "tools/box/model/PageServer.cs", line: 882, check: "the Access Code card shows the page's address with the code in it, the one the box answers at /api/access-code. A browser with no cookie gets the page at that address and 401 without the code. Copy Address puts it on the clipboard once, and the search finds the card by the word code" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        window.fetch = ownFetch;
        document.execCommand = ownExec;
        if (clip) clip.writeText = ownWrite;
        try {
            if (vm() && q0 !== null && vm().SettingsSearchText !== q0) M.set(vm(), "SettingsSearchText", q0);
            if (vm() && g0 !== null && vm().SelectedSettingsGroup !== g0) M.set(vm(), "SelectedSettingsGroup", g0);
        } catch (e2) { }
    }
    return out;
})()
