// Clicks the title bar's Full Screen (shell/shell.js, MainWindow.xaml
// 168-210 and MainWindow.xaml.cs 6840-6882) on a box. What it checks:
// - The button's name, size and place: 40 by 32, 10 under the bar's top,
//   after the profile pill, read as off, with the full screen glyph at
//   13.96.
// - A press takes the page's window to full screen, the button reads as
//   on and shows the back-to-window glyph at 16, and a second press
//   brings the window back.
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
        await press(b);
        await B.waitFor(function () { return !!document.fullscreenElement && b.getAttribute("aria-pressed") === "true"; }, 4000, "full screen");
        var on = glyphOf(b);
        if (!on || on.size !== 16 || !on.d || on.d === off.d) throw new Error("the back-to-window glyph is missing or not at 16");
        await press(b);
        await B.waitFor(function () { return !document.fullscreenElement && b.getAttribute("aria-pressed") === "false"; }, 4000, "back to the window");
        if (glyphOf(b).d !== off.d) throw new Error("the full screen glyph did not come back");
        out.records.push({ line: 173, check: "Full Screen, 40 by 32 and 10 under the bar's top after the pill, takes the page's "
            + "window to full screen and reads as on with the back-to-window glyph, and a second press brings the window back "
            + "with the full screen glyph" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
        if (document.fullscreenElement && document.exitFullscreen) await document.exitFullscreen().catch(function () { });
    }
    if (!out.ok) out.records = [];
    return out;
})()
