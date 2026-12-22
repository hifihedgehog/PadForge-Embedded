// Checks that a text the box copies reaches this computer's clipboard over
// plain http, where a page has no navigator.clipboard: the box's
// { op: "clipboard" } message, which comes after the press, copied by
// execCommand("copy") (web/shell/shell.js, putOnClipboard and
// copyByCommand). The scripts of each Copy put a stand-in in
// execCommand's place. This one lets the browser answer.
//
// - Copy in a controller's More (PadPage.xaml.cs 2226-2233), pressed with
//   the real mouse: the browser runs the command, raises its own copy event
//   with the box's text selected, and says it copied.
// - The same text sent 1, 3 and 4.5 seconds after a press on nothing is
//   still taken, and one 6 seconds after is refused, since a press counts
//   for 5 seconds in Chromium. The model sends the call then, so no press
//   goes with it.
// - Before any press the browser refuses it.
//
// Every copy event is canceled with nothing in it, so the clipboard of the
// computer the run is on keeps what it held. The notes give counts, times
// and lengths only. Where the box lists no controller the run makes one
// with no device, and deletes it at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml.cs");
    var startHash = location.hash, made = -1;
    var ownExec = document.execCommand, tries = [], events = 0, pressed = null;

    function onCopy(e) {
        if (!e.isTrusted) return;
        events++;
        e.preventDefault();
        e.stopImmediatePropagation();
    }
    function onPress(e) { if (e.isTrusted) pressed = performance.now(); }
    async function press(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The next copy the page tries, with what the browser said to it.
    async function next(count, what) {
        await B.waitFor(function () { return tries.length > count; }, 15000, "the page's copy " + what);
        return tries[count];
    }
    function said(t) { return t.enabled + "/" + t.done + "/" + t.events; }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 90000);
        if (window.isSecureContext || navigator.clipboard) throw new Error("the page is on a secure address, where it has navigator.clipboard");
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length === 0) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
            made = S.navItems()[0].PadIndex;
        }
        var pi = S.navItems()[0].PadIndex;
        location.hash = "#/pad/" + (pi + 1);
        var more = await B.waitFor(function () {
            var b = document.querySelector("#page-pad .pad-more");
            return b && b.getClientRects().length > 0 && b;
        }, 15000, "the controller's More");

        document.addEventListener("copy", onCopy, true);
        window.addEventListener("pointerdown", onPress, true);
        document.execCommand = function (command) {
            if (command !== "copy") return ownExec.apply(document, arguments);
            var t = { enabled: document.queryCommandEnabled("copy"), text: String(document.getSelection()), at: performance.now() }, was = events;
            t.done = ownExec.apply(document, arguments);
            t.events = events - was;
            tries.push(t);
            return t.done;
        };

        // -- No press yet --
        B.step("no press");
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && Array.isArray(p.$commands) && p.$commands.indexOf("CopySettingsCommand") >= 0 && p;
        }, 10000, "the controller's Copy on the box");
        if (pressed !== null) throw new Error("the page had a press before the run's first");
        var sent = performance.now();
        M.invoke(pad, "CopySettingsCommand");
        var none = await next(0, "with no press");
        out.notes.push("the first Copy after the page opened: " + Math.round(none.at - sent) + " ms from the call to the copy, " + none.text.length + " characters");
        if (none.done || none.enabled || none.events) throw new Error("with no press the browser said " + said(none) + ", so the run can prove nothing");

        // -- Copy, pressed --
        B.step("Copy");
        await press(more, "the controller's More");
        var item = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".kit-menu-popup .kit-menu-item"), function (n) {
                return n.textContent === "Copy" && n.closest(".kit-menu").getAnimations().length === 0;
            })[0];
        }, 5000, "Copy in the menu");
        await press(item, "Copy");
        var one = await next(1, "after Copy's press");
        if (!one.done || !one.enabled || one.events !== 1) throw new Error("after Copy's press the browser said " + said(one));
        if (!one.text || one.text !== none.text) throw new Error("the text selected for the copy is not the box's, " + one.text.length + " characters");
        out.notes.push("Copy pressed: the browser copied " + one.text.length + " characters " + Math.round(one.at - pressed) + " ms after the press");
        out.records.push({ line: 2226, check: "Copy in a controller's More, pressed with the mouse over plain http: the box's text comes back after the press, and the "
            + "browser runs execCommand(\"copy\") on it, raising its copy event with the text selected and answering that it copied" });

        // -- How long a press counts --
        var WAIT = [[1000, true], [3000, true], [4500, true], [6000, false]], got = [];
        for (var i = 0; i < WAIT.length; i++) {
            B.step("a copy " + WAIT[i][0] + " ms after a press");
            await press(document.querySelector("#titlebar .tb-name"), "the name in the title bar, which does nothing");
            var from = pressed, k = tries.length;
            await B.sleep(Math.max(0, WAIT[i][0] - (performance.now() - from)));
            M.invoke(S.padOf(pi), "CopySettingsCommand");
            var t = await next(k, WAIT[i][0] + " ms after a press");
            got.push(Math.round(t.at - from) + " ms " + (t.done ? "copied" : "refused"));
            if (t.done !== WAIT[i][1] || (t.events === 1) !== WAIT[i][1])
                throw new Error("a copy " + Math.round(t.at - from) + " ms after a press: the browser said " + said(t));
        }
        out.notes.push("a press counts: " + got.join(", "));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        document.execCommand = ownExec;
        document.removeEventListener("copy", onCopy, true);
        window.removeEventListener("pointerdown", onPress, true);
        try {
            if (made >= 0) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return S.navItems().length === 0; }, 10000, "the slot's delete");
                out.notes.push("clean-up: the run's controller was deleted");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
