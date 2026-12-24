// Reads the page's name back: the tab's title (MainViewModel.cs 140), the
// title bar's icon and name (MainWindow.xaml 79-82) and About's name line
// (AboutPage.xaml 86, Common_PadForge at Strings.resx 127). The notes give
// booleans.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var out = B.result("MainWindow.xaml");
    try {
        B.deadline(40000);
        var head = await B.waitFor(function () { return document.querySelector("#titlebar .tb-head"); }, 10000, "the title bar's head");
        var icon = await B.waitFor(function () {
            var i = document.querySelector("#titlebar .tb-icon");
            return i && i.complete && i.naturalWidth > 0 ? i : null;
        }, 10000, "the title bar's icon");
        var box = icon.getBoundingClientRect();
        location.hash = "#/about";
        var line = await B.waitFor(function () { return document.querySelector(".about-app-name"); }, 20000, "About's name line");
        var title = document.title === "PadForge";
        var bar = head.innerText.trim() === "PadForge";
        var drawn = icon.naturalWidth === 571 && icon.naturalHeight === 533 && box.width === 24 && box.height === 24;
        var about = line.textContent.indexOf("PadForge ") === 0;
        out.notes.push("the tab's title " + title + ", the title bar's name " + bar + ", its icon " + drawn + ", About's name line " + about);
        out.ok = title && bar && drawn && about;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    return out;
})()
