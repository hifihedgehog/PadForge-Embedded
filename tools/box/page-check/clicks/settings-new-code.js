// Presses New Code on the Settings page's Access Code card (accessCodeCard,
// pages/settings.js) and checks who is still in (NewCode,
// model/PageServer.cs): the page that asked keeps its socket, another page of
// the same browser comes back by itself, the old code opens nothing, the new
// one opens the page, and a request that is not the page's own makes no code.
//
// A second browser shows that the others are signed out. Start the script
// there first, with --set '{"role":"other"}' and a --limit of 120, and then
// here without a role. The second one keeps a view of the page in a frame,
// since a page that is signed out loads again, which would end the script. It
// waits until that view asks for the code. Nothing here says a code: the notes
// hold yes and no alone. The box keeps its new code.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("pages/settings.js");
    var PATH = "/api/access-code", CODE = "Access Code", RENEW = "New Code"; // Strings.resx 1102 and 1104
    var ownFetch = window.fetch, frame = null, drops = 0, off = null, group0 = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return q('#page-settings .st-card[data-card="' + CODE + '"]'); }
    function address() { var a = card() && q(".st-code-address", card()); return a ? a.textContent : ""; }
    async function served() {
        var r = await ownFetch.call(window, PATH, { credentials: "same-origin", cache: "no-store" });
        if (r.status !== 200) throw new Error(PATH + " answers " + r.status);
        return r.json();
    }
    async function opens(code) {
        return (await ownFetch.call(window, "/?code=" + code, { credentials: "omit", cache: "no-store" })).status;
    }
    async function asks(options) {
        options.method = "POST";
        options.cache = "no-store";
        return (await ownFetch.call(window, PATH, options)).status;
    }
    async function addFrame() {
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:600px;height:400px;border:0;opacity:0.01;pointer-events:none";
        frame.src = "/#/about";
        document.body.appendChild(frame);
        await B.waitFor(function () { var s = frame.contentWindow.BoxShell; return s && s.link === true; }, 20000, "a second page of this browser");
    }

    try {
        if (!M || !S) throw new Error("the page's model is missing");
        B.deadline(args.limitMs || 90000);

        if (args.role === "other") {
            await addFrame();
            // This page itself may not load again.
            window.fetch = function (what) { return what === "/" ? new Promise(function () { }) : ownFetch.apply(window, arguments); };
            var old = (await served()).code;
            B.step("the other browser's New Code");
            await B.waitFor(function () { return q("#code", frame.contentDocument); }, 100000, "this browser to be asked for the code");
            if (S.link !== false) throw new Error("this browser's socket is still open");
            if (await asks({ credentials: "same-origin", headers: { "X-PadForge-Page": "x" } }) !== 401) throw new Error("this browser made a new code");
            if ((await ownFetch.call(window, PATH, { credentials: "same-origin", cache: "no-store" })).status !== 401) throw new Error("this browser still reads the code");
            if (await opens(old) !== 401) throw new Error("the old code still opens the page");
            out.records.push({ line: 0, check: "a new code from another browser closes this one's socket, its page asks for the code, and neither its cookie nor the old code opens the page" });
            out.ok = true;
            return out;
        }

        await B.waitFor(function () { return !!vm(); }, 20000, "the settings");
        group0 = vm().SelectedSettingsGroup;
        if (group0 && group0 !== "General") M.set(vm(), "SelectedSettingsGroup", "General");
        await B.waitFor(function () { return shows(card()) && address(); }, 20000, "the access code's card");
        var before = await served();
        await addFrame();
        off = S.on("link", function (up) { if (!up) drops++; });

        B.step("requests that are not the page's own");
        var bare = await asks({ credentials: "same-origin" }), stranger = await asks({ credentials: "omit", headers: { "X-PadForge-Page": S.ownName } });
        if (bare !== 403 || stranger !== 401) throw new Error("a request without the page's name is answered " + bare + " and one without the cookie " + stranger);
        if ((await served()).code !== before.code) throw new Error("one of them made a new code");
        out.notes.push("a request without the page's name is answered 403, one without the cookie 401, and the code stays");

        B.step(RENEW);
        var button = Array.prototype.slice.call(card().querySelectorAll("button")).filter(function (b) { return b.textContent === RENEW; })[0];
        B.click(B.reachable(button, RENEW), RENEW);
        await B.waitFor(function () { return address() && address() !== before.address; }, 10000, "the new address");
        var after = await served();
        if (!/^\d{8}$/.test(after.code) || after.code === before.code) throw new Error("the new code is not another eight digits");
        if (address() !== after.address) throw new Error("the card's address is not the box's");
        if (button.disabled) throw new Error(RENEW + " stays off");
        var oldOne = await opens(before.code), newOne = await opens(after.code);
        if (oldOne !== 401 || newOne !== 200) throw new Error("the old code is answered " + oldOne + " and the new one " + newOne);
        out.notes.push("the card shows the new address, the old code is refused and the new one opens the page");

        B.step("this browser");
        await B.waitFor(function () { var s = frame.contentWindow && frame.contentWindow.BoxShell; return s && s.link === false; }, 5000, "the second page's socket to close");
        await B.waitFor(function () { var s = frame.contentWindow.BoxShell; return s && s.link === true; }, 15000, "the second page to come back");
        if (q("#code", frame.contentDocument)) throw new Error("the second page asks for the code");
        await B.fresh();
        if (drops || S.link !== true) throw new Error("the page that asked lost its socket");
        out.records.push({ line: 0, check: "New Code makes another code, the page that asked keeps its socket, a second page of the browser comes back by itself, the old code is refused and the new one opens the page" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        window.fetch = ownFetch;
        if (off) off();
        if (frame) frame.remove();
        if (group0 && group0 !== "General") M.set(vm(), "SelectedSettingsGroup", group0);
    }
    return out;
})()
