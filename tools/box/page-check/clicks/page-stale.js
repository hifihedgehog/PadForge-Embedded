// Checks that a page asks the box nothing about objects of a connection that
// ended (data/model.js). The box gives its objects their numbers as it runs, so
// after a restart an old number is another object's. The page under test is a
// second one in a frame, and what it sends is read there. Its connection ends
// as the box ends it for a new access code (PageServer.cs, NewCode), and the
// state that follows is held back, as a slow network holds it.
// - Between the new connection and its state, a switch of the Settings page
//   sends nothing.
// - An object of the state before it sends nothing afterward either.
// - Add a Controller opened between the two has its tiles once the state comes.
// - The profile switcher that was open has the new state's profiles.
// - The new state's own objects are written and asked as before.
(async function () {
    "use strict";
    var B = window.BoxClick, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("data/model.js");
    var frame = null, sent = [], held = null;

    function there() { return frame.contentWindow; }
    function q(sel) { return frame.contentDocument.querySelector(sel); }
    function model() { return there().padforge.model; }
    // The frame's sockets from here on tell what they send, and keep back
    // what comes while held is a list.
    function listen() {
        var w = there(), Own = w.WebSocket;
        var send = Own.prototype.send;
        Own.prototype.send = function (d) {
            if (typeof d === "string") sent.push(JSON.parse(d));
            return send.apply(this, arguments);
        };
        w.WebSocket = class extends Own {
            set onmessage(fn) {
                super.onmessage = function (ev) { if (held) held.push(function () { fn(ev); }); else fn(ev); };
            }
        };
    }
    function release() {
        var list = held;
        held = null;
        list.forEach(function (go) { go(); });
    }
    function toggle() { return q("#page-settings:not([hidden]) .st-panel:not([hidden]) input[type=checkbox]") || q("#page-settings input[type=checkbox]"); }

    try {
        B.deadline(args.limitMs || 60000);
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:900px;border:0;z-index:100000;background:#000";
        frame.src = "/#/settings";
        document.body.appendChild(frame);
        await B.waitFor(function () { return there() && there().BoxShell && there().BoxShell.link && toggle(); }, 20000, "the page in the frame");
        listen();
        q("#tb-profile").click();
        var row = await B.waitFor(function () { return q(".pf-switcher-row"); }, 5000, "the profile switcher");
        var old = model().root().Main.Settings;

        B.step("a connection whose state has not come");
        held = [];
        var r = await fetch("/api/access-code", {
            method: "POST", headers: { "X-PadForge-Page": S.ownName }, credentials: "same-origin", cache: "no-store"
        });
        if (r.status !== 200) throw new Error("the box answers " + r.status + " to a new code");
        await B.waitFor(function () { return held.length > 0 && there().BoxShell.link; }, 20000, "the new connection");
        sent = [];
        var box = toggle();
        box.click();
        await B.sleep(300);
        if (sent.length) throw new Error("before the box's state came the page sent " + sent.length + " messages about an old object: "
            + sent.map(function (m) { return m.op + " " + (m.prop || m.command); }).join(", "));
        out.notes.push("a switch pressed before the box's state came sent nothing");

        there().BoxShell.openAddController(q("#tb-profile"));

        B.step("an object of the state before");
        release();
        await B.waitFor(function () { return model().root().Main.Settings !== old; }, 5000, "the new state");
        await B.waitFor(function () { return q(".type-tile"); }, 5000, "the tiles of Add a Controller, opened before the state came");
        there().BoxShell.closeDialog(false);
        if (row.isConnected) throw new Error("the profile switcher shows the rows of the state before");
        sent = [];
        model().set(old, "SelectedLanguage", old.SelectedLanguage);
        model().invoke(old, "CheckForUpdatesCommand");
        model().reread(old, "SelectedLanguage");
        if (sent.length) throw new Error("the page sent " + sent.length + " messages about an object of an ended connection");
        out.notes.push("an object of the ended connection sent nothing");

        B.step("the state's own objects");
        await B.waitFor(function () { return toggle(); }, 5000, "the switch");
        var was = toggle().checked;
        sent = [];
        toggle().click();
        await B.waitFor(function () { return sent.length > 0 && toggle().checked !== was; }, 5000, "the switch to change");
        await B.sleep(500);
        toggle().click();
        await B.waitFor(function () { return toggle().checked === was; }, 5000, "the switch to change back");
        await B.sleep(500);

        out.records.push({ line: 0, check: "after a connection ended, the page sends nothing about the objects it had, neither before the "
            + "new state comes nor after it, what the shell has open follows the new state, and the new state's objects are written as before" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        if (frame) frame.remove();
    }
    return out;
})()
