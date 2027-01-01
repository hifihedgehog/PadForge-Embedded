// Checks About's Built With (Views/AboutPage.xaml 157-1782 at bb59658c8)
// against the notices the page serves.
// - Every credit of /notices.html is a row there, under the same name. Its
//   headings that name no credit, Trademarks among them, are not.
// - PadForge's own credits for its parts on the box are rows too, each once,
//   and a search for SDL3 finds its row. Their list is in the order of names.
//   None names a file of PadForge's for Windows, or a part the box does not
//   have.
// - The mouse drawing and the Aurebesh font are among them, in PadForge's
//   names (Strings.resx 5502 and 5837) with their licenses' chips, and so
//   is Chromium, whose key table the page carries.
// - The notices give the address of the program's source above the entries,
//   and call the Pi by its name. "The box" is a name in the source alone.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var out = B.result("Views/AboutPage.xaml");
    function texts(root, sel) {
        return Array.prototype.map.call(root.querySelectorAll(sel), function (e) { return e.textContent.replace(/\s+/g, " ").trim(); });
    }
    try {
        var doc = new DOMParser().parseFromString(await (await fetch("/notices.html")).text(), "text/html");
        var entries = texts(doc, "h2:not(.not-a-credit)");
        var boxed = texts(doc, "h1, h2, p").filter(function (t) { return /\b(the|this) box\b|\bbox's\b/i.test(t); });
        if (boxed.length) throw new Error(boxed.length + " of the notices call the Pi the box, the first: " + boxed[0].slice(0, 100));
        await B.waitFor(function () { return texts(document, "#page-about .about-credit-name").length > 0; }, 15000, "About's credits");
        var rows = texts(document, "#page-about .about-credit-name");
        var gone = entries.filter(function (n) { return rows.indexOf(n) < 0; });
        if (gone.length) throw new Error("About does not list " + gone.join(", ") + " of the notices");
        var twice = rows.filter(function (n, i) { return rows.indexOf(n) !== i; });
        if (twice.length) throw new Error("About lists " + twice.join(", ") + " twice");
        if (rows.indexOf("Trademarks") >= 0) throw new Error("About lists Trademarks as a credit");
        ["HidHide", "BthPS3", "OpenXInput", "iCUE SDK", "usbip-win2", "Microsoft GameInput"].forEach(function (n) { if (rows.indexOf(n) >= 0) throw new Error("About credits " + n + ", which the box does not have"); });
        var keys = rows.map(function (n) { return n.replace(/^[^A-Za-z0-9]+/, "").toLowerCase(); });
        if (keys.slice().sort().join("|") !== keys.join("|")) throw new Error("the credits are not in the order of their names");
        texts(document, "#page-about .about-credit-desc").forEach(function (d) { if (/\.dll/.test(d)) throw new Error("a credit names a file for Windows: " + d); });
        [["Zergatul.Obs.InputOverlay", "MIT"], ["Aurebesh font", "OFL-1.1"], ["Chromium", "BSD 3-Clause"],
            ["SDL3", "zlib"], ["HIDMaestro", "MIT"], ["Monado", "BSL-1.0"], ["HIDAPI", "BSD-style"], ["OpenVR API", "BSD 3-Clause"], ["pcsc-sharp", "BSD 2-Clause"], ["FFmpeg", "LGPL-2.1-or-later"], [".NET 10", "MIT"], ["Colorways", "Copyrighted"]].forEach(function (want) {
            var row = Array.prototype.filter.call(document.querySelectorAll("#page-about .about-credit-row"), function (r) { return texts(r, ".about-credit-name")[0] === want[0]; })[0];
            if (!row) throw new Error(want[0] + " has no row");
            if (texts(row, ".about-chip")[0] !== want[1]) throw new Error(want[0] + "'s chip does not read " + want[1]);
        });
        var search = document.querySelector("#page-about .about-search-input");
        await B.typeLive(search, "SDL3", "the search field", 20);
        var found = Array.prototype.filter.call(document.querySelectorAll("#page-about .about-credit-list .about-credit-row"), function (r) { return r.getClientRects().length > 0; });
        if (!found.some(function (r) { return texts(r, ".about-credit-name")[0] === "SDL3"; })) throw new Error("a search for SDL3 finds " + found.length + " credits and not SDL3");
        await B.press(search, "Escape", "the search field");
        var link = doc.querySelector("a"), first = doc.querySelector("h2");
        if (!link || !(link.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) || link.getAttribute("href") !== link.textContent) throw new Error("the notices give no address of the source above their entries");
        out.notes.push(rows.length + " credits, " + entries.length + " of them entries of the notices");
        out.records.push({ line: 157, check: "Built With lists every credit of the notices the page serves and PadForge's own for its parts on the box, the mouse drawing and the Aurebesh font among them with their licenses, and the notices give the address of the program's source above the entries" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    }
    return out;
})()
