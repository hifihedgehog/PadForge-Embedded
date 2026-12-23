// Checks that a page whose program became another build loads again, and only
// when nobody is in the middle of something (comesFromOther, loadWhenFree and
// inUse, shell/shell.js). The page under test is a second one in a frame,
// since a load ends the script of its own page. The run changes the build
// that page thinks it came from (BoxWords.build), which is what an update
// changes on the other side, and ends its connection the way the box does: a
// new access code closes every socket but the asking page's (PageServer.cs,
// NewCode). The box keeps its new code, and nothing here says one.
(async function () {
    "use strict";
    var B = window.BoxClick, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("shell/shell.js");
    var NOTE = "padforge-build-load", frame = null, loads = 0;

    function there() { return frame.contentWindow; }
    function doc() { return frame.contentDocument; }
    function q(sel) { return doc().querySelector(sel); }
    function up() { var s = there() && there().BoxShell; return !!s && s.link === true; }
    // A page that has not loaded again still holds the run's mark.
    function same() { return there().pageCheckMark === true; }
    function older() {
        there().pageCheckMark = true;
        there().BoxWords.build = "0123456789ab";
    }
    // Ends the frame's connection and waits until it is back or its page has
    // loaded again.
    async function cut(what) {
        var mark = there().pageCheckMark, left = false;
        var off = there().BoxShell.on("link", function (on) { if (!on) left = true; });
        var r = await fetch("/api/access-code", {
            method: "POST", headers: { "X-PadForge-Page": S.ownName }, credentials: "same-origin", cache: "no-store"
        });
        if (r.status !== 200) throw new Error("the box answers " + r.status + " to a new code");
        await B.waitFor(function () { return left || there().pageCheckMark !== mark; }, 5000, what + ": the connection to end");
        try { off(); } catch (e) { }
        await B.waitFor(function () { return doc().readyState === "complete" && up(); }, 20000, what + ": the page to be back");
    }
    async function loaded(what) {
        await B.waitFor(function () { return !same() && doc().readyState === "complete" && up(); }, 15000, what + ": the page to load again");
        loads++;
        if (there().BoxWords.build !== window.BoxWords.build) throw new Error(what + ": the page came from another build than this one");
        // The next case is an update of its own.
        sessionStorage.removeItem(NOTE);
    }
    async function stays(what) {
        await B.sleep(2500);
        if (!same()) throw new Error(what + ": the page loaded again");
        if (!up()) throw new Error(what + ": the page is not connected");
    }

    try {
        if (!S || !window.BoxWords.build) throw new Error("the page names no build");
        B.deadline(args.limitMs || 120000);
        sessionStorage.removeItem(NOTE);
        frame = document.createElement("iframe");
        frame.style.cssText = "position:fixed;left:0;top:0;width:1280px;height:900px;border:0;z-index:100000;background:#000";
        frame.src = "/#/about";
        document.body.appendChild(frame);
        await B.waitFor(function () { return there() && there().BoxShell && up() && q("#page-about input"); }, 20000, "the page in the frame");

        B.step("the same build");
        there().pageCheckMark = true;
        await cut("the same build");
        await stays("the same build");
        out.notes.push("a lost connection to the same build loads nothing");

        B.step("another build");
        older();
        await cut("another build");
        await loaded("another build");
        if (there().location.hash !== "#/about") throw new Error("the page came back at " + there().location.hash);
        out.notes.push("another build loads the page again at the same address");

        B.step("a window that is open");
        older();
        q("#tb-search").click();
        await B.waitFor(function () { return q(".shell-dialog"); }, 3000, "Search to open");
        await cut("a window that is open");
        await stays("a window that is open");
        there().BoxShell.closeDialog(true);
        if (q(".shell-dialog")) throw new Error("Search did not close");
        await loaded("a window that closed");
        out.notes.push("with Search open the page stays, and it loads again once Search is closed");

        B.step("text that is typed");
        older();
        var box = await B.waitFor(function () { return q("#page-about input"); }, 5000, "the About page's search");
        box.focus();
        box.value = "sd";
        box.dispatchEvent(new (there().InputEvent)("input", { bubbles: true, data: "d", inputType: "insertText" }));
        await cut("text that is typed");
        await stays("text that is typed");
        if (box.value !== "sd") throw new Error("the box lost its text");
        box.blur();
        await loaded("a box that was left");
        out.notes.push("while a box with typed text has the focus the page stays, and it loads again once the box is left");

        B.step("a press that is held");
        older();
        doc().body.dispatchEvent(new (there().PointerEvent)("pointerdown", { bubbles: true }));
        await cut("a press that is held");
        await stays("a press that is held");
        doc().body.dispatchEvent(new (there().PointerEvent)("pointerup", { bubbles: true }));
        await loaded("a press that ended");

        B.step("one load for one build");
        sessionStorage.setItem(NOTE, window.BoxWords.build);
        older();
        await cut("a second load for the same build");
        await stays("a second load for the same build");
        out.notes.push("a page that already loaded again for a build does not do so twice");

        out.records.push({ line: 0, check: "a page that came from another build loads again after its connection was lost, " + loads
            + " times in the run, and waits while a window is open, text is being typed or a press is held" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        sessionStorage.removeItem(NOTE);
        if (frame) frame.remove();
    }
    return out;
})()
