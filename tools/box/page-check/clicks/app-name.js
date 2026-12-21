// Reads the page's name back: the tab's title (MainViewModel.cs 140), the
// title bar's name (MainWindow.xaml 81) and About's name line
// (AboutPage.xaml 86, Common_PadForge at Strings.resx 127). The notes give
// booleans.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var out = B.result("MainWindow.xaml");
    try {
        B.deadline(40000);
        var head = await B.waitFor(function () { return document.querySelector("#titlebar .tb-head"); }, 10000, "the title bar's head");
        location.hash = "#/about";
        var line = await B.waitFor(function () { return document.querySelector(".about-app-name"); }, 20000, "About's name line");
        var title = document.title === "PadForge";
        var bar = head.textContent === "PadForge";
        var about = line.textContent.indexOf("PadForge ") === 0;
        out.notes.push("the tab's title " + title + ", the title bar's name " + bar + ", About's name line " + about);
        out.ok = title && bar && about && !old;
    } catch (e) {
        out.error = String(e && e.message || e);
    }
    return out;
})()
