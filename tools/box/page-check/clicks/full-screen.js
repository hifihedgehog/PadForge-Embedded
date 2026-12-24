// Clicks the title bar's Full Screen (shell/shell.js, MainWindow.xaml
// 168-210 at bb59658c8 and MainWindow.xaml.cs 6863-6905) on a box. What it checks:
// - The button's name, size and place: 40 by 32, 10 under the bar's top,
//   after the profile pill, read as off, with the full screen glyph at
//   13.96.
// - A press asks the browser to take the page's root element to full
//   screen, the button then reads as on and shows the back-to-window
//   glyph at 16, and a second press asks to leave it. The run's headless
//   Edge refuses full screen (its requestFullscreen rejects "not granted"
//   with the press's activation, seen on a board's page), so
//   the run answers the two requests itself, as the browser does: it holds
//   the element and raises fullscreenchange.
// - A page whose browser gives no full screen, as a frame that is not allowed
//   it has none, shows no button.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var args = window.__boxClick || {};
    var out = B.result("MainWindow.xaml");
    var W = { full: "Full Screen" }; // Strings.resx 180
    function glyphOf(b) {
        var s = b.querySelector("svg.ui-symbol"), p = s && s.querySelector("path");
        return s ? { size: +s.getAttribute("width"), d: p ? p.getAttribute("d") : "" } : null;
    }
    async function press(b) {
        var r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    var restore = null, frame = null;
    try {
        if (!B) throw new Error("the kit is missing");
        B.deadline(args.limitMs || 60000);
        var b = await B.waitFor(function () { return document.getElementById("tb-full"); }, 15000, "Full Screen");
        var bar = document.getElementById("titlebar").getBoundingClientRect(), r = b.getBoundingClientRect();
        var pill = document.getElementById("tb-profile");
        if (b.getAttribute("aria-label") !== W.full) throw new Error("Full Screen's name reads otherwise");
        if (Math.abs(r.width - 40) > 0.5 || Math.abs(r.height - 32) > 0.5 || Math.abs(r.top - bar.top - 10) > 0.5)
            throw new Error("Full Screen is " + r.width + " by " + r.height + ", " + (r.top - bar.top) + " under the bar's top");
        if (!pill || pill.getBoundingClientRect().right > r.left) throw new Error("Full Screen does not follow the pill");
        if (b.getAttribute("aria-pressed") !== "false" || document.fullscreenElement) throw new Error("Full Screen reads as on at the start");
        var off = glyphOf(b);
        if (!off || off.size !== 13.96 || !off.d) throw new Error("the full screen glyph is missing or not at 13.96");

        B.step("full screen");
        var asked = [], held = null;
        var ownRequest = Element.prototype.requestFullscreen, ownExit = document.exitFullscreen;
        Object.defineProperty(document, "fullscreenElement", { configurable: true, get: function () { return held; } });
        Element.prototype.requestFullscreen = function () {
            asked.push(this === document.documentElement ? "root" : "other");
            held = this;
            setTimeout(function () { document.dispatchEvent(new Event("fullscreenchange")); }, 0);
            return Promise.resolve();
        };
        document.exitFullscreen = function () {
            asked.push("exit");
            held = null;
            setTimeout(function () { document.dispatchEvent(new Event("fullscreenchange")); }, 0);
            return Promise.resolve();
        };
        restore = function () {
            Element.prototype.requestFullscreen = ownRequest;
            document.exitFullscreen = ownExit;
            delete document.fullscreenElement;
        };
        await press(b);
        await B.waitFor(function () { return !!document.fullscreenElement && b.getAttribute("aria-pressed") === "true"; }, 4000, "full screen");
        var on = glyphOf(b);
        if (!on || on.size !== 16 || !on.d || on.d === off.d) throw new Error("the back-to-window glyph is missing or not at 16");
        await press(b);
        await B.waitFor(function () { return !document.fullscreenElement && b.getAttribute("aria-pressed") === "false"; }, 4000, "back to the window");
        if (glyphOf(b).d !== off.d) throw new Error("the full screen glyph did not come back");
        if (asked.join(",") !== "root,exit") throw new Error("the presses asked " + asked.join(","));
        out.records.push({ line: 173, check: "Full Screen, 40 by 32 and 10 under the bar's top after the pill, asks the browser to "
            + "take the page's root to full screen and, with the request answered as the browser answers it, reads as on with "
            + "the back-to-window glyph. A second press asks to leave it and the full screen glyph comes back. The run's "
            + "headless Edge refuses full screen itself, so the run answered the requests" });

        B.step("a browser without full screen");
        frame = document.createElement("iframe");
        frame.allow = "fullscreen 'none'";
        frame.style.cssText = "position: fixed; right: 0; bottom: 0; width: 1000px; height: 400px; border: 0";
        frame.src = "/#/home";
        document.body.appendChild(frame);
        var there = await B.waitFor(function () { return frame.contentDocument && frame.contentDocument.getElementById("tb-full"); }, 15000, "the frame's title bar");
        if (frame.contentDocument.fullscreenEnabled) throw new Error("the frame has full screen, so it shows nothing");
        if (there.getClientRects().length) throw new Error("Full Screen shows where the browser gives none");
        out.records.push({ line: 173, check: "Full Screen does not show in a browser that gives a page no full screen" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        if (restore) restore();
        if (frame) frame.remove();
    }
    if (!out.ok) out.records = [];
    return out;
})()
