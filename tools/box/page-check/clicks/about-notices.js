// Checks About's Built With (Views/AboutPage.xaml 157-1782 at bb59658c8)
// against the notices the page serves.
// - Every entry of /notices.html is a row there, under the same name, and
//   no row is there without an entry.
// - The mouse drawing and the Aurebesh font are among them, in PadForge's
//   names (Strings.resx 5502 and 5837) with their licenses' chips.
// - The notices give the address of the program's source above the entries.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var out = B.result("Views/AboutPage.xaml");
    function texts(root, sel) {
        return Array.prototype.map.call(root.querySelectorAll(sel), function (e) { return e.textContent.replace(/\s+/g, " ").trim(); });
    }
    try {
        var doc = new DOMParser().parseFromString(await (await fetch("/notices.html")).text(), "text/html");
        var entries = texts(doc, "h2");
        await B.waitFor(function () { return texts(document, "#page-about .about-credit-name").length > 0; }, 15000, "About's credits");
        var rows = texts(document, "#page-about .about-credit-name");
        if (rows.slice().sort().join("|") !== entries.slice().sort().join("|")) throw new Error("About lists " + rows.length + " credits, the notices hold " + entries.length + ", or their names differ");
        [["Zergatul.Obs.InputOverlay", "MIT"], ["Aurebesh font", "OFL-1.1"]].forEach(function (want) {
            var row = Array.prototype.filter.call(document.querySelectorAll("#page-about .about-credit-row"), function (r) { return texts(r, ".about-credit-name")[0] === want[0]; })[0];
            if (!row) throw new Error(want[0] + " has no row");
            if (texts(row, ".about-chip")[0] !== want[1]) throw new Error(want[0] + "'s chip does not read " + want[1]);
        });
        var link = doc.querySelector("a"), first = doc.querySelector("h2");
        if (!link || !(link.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) || link.getAttribute("href") !== link.textContent) throw new Error("the notices give no address of the source above their entries");
        out.notes.push(rows.length + " credits, each an entry of the notices");
        out.records.push({ line: 157, check: "Built With lists every entry of the notices the page serves and nothing else, the mouse drawing and the Aurebesh font among them with their licenses, and the notices give the address of the program's source above the entries" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    }
    return out;
})()
