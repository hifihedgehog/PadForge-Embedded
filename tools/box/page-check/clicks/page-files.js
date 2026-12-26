// Checks that a browser that has the page's scripts and styles does not get
// them again (SendFile, model/PageServer.cs). Each file that the page names
// comes with a mark. A question with that mark is answered without the file,
// and one with another mark gets it whole.
//
// And that no script fades with one step that has no place. A browser takes
// such a step for the end, so the part would fade out and jump back in place
// of coming up from nothing.
(async function () {
    "use strict";
    var B = window.BoxClick;
    var out = B.result("model/PageServer.cs");
    // The words of the page's language, which the program makes for each load.
    var MADE = "/words.js";

    function check(line, ok, what) {
        if (!ok) throw new Error("not so: " + what);
        out.records.push({ line: line, check: what });
    }
    async function ask(url, mark) {
        var r = await fetch(url, { cache: "no-store", credentials: "same-origin", headers: mark ? { "If-None-Match": mark } : {} });
        return { status: r.status, mark: r.headers.get("ETag"), length: (await r.arrayBuffer()).byteLength };
    }

    try {
        var files = Array.prototype.map.call(document.querySelectorAll("script[src], link[rel=stylesheet][href]"), function (el) {
            return el.getAttribute("src") || el.getAttribute("href");
        }).filter(function (url) { return url.charAt(0) === "/" && url !== MADE; });
        check("files", files.length > 20, "the page names " + files.length + " files of its own");
        var first = [], again = [], other = [], bytes = 0, sent = 0;
        for (var i = 0; i < files.length; i++) {
            var whole = await ask(files[i]);
            if (whole.status !== 200 || !whole.length) throw new Error(files[i] + " is answered with " + whole.status + " and " + whole.length + " bytes");
            bytes += whole.length;
            if (!whole.mark) { first.push(files[i]); continue; }
            var same = await ask(files[i], whole.mark);
            sent += same.length;
            if (same.status !== 304 || same.length) again.push(files[i] + " " + same.status + " " + same.length);
            var changed = await ask(files[i], '"another"');
            if (changed.status !== 200 || changed.length !== whole.length) other.push(files[i] + " " + changed.status + " " + changed.length);
        }
        check("mark", first.length === 0, "each comes with a mark" + (first.length ? ", but not " + first.join(" ") : ""));
        check("same", again.length === 0 && sent === 0, "asked for with its mark, none of them is sent again, which are " + bytes + " bytes" + (again.length ? ", but " + again.join(", ") : ""));
        check("other", other.length === 0, "asked for with another mark, each comes whole" + (other.length ? ", but " + other.join(", ") : ""));
        var bare = [];
        for (var f = 0; f < files.length; f++) {
            if (!/\.js(\?|$)/.test(files[f])) continue;
            var text = await (await fetch(files[f], { credentials: "same-origin" })).text();
            (text.match(/\.animate\(\s*\[\s*\{[^{}]*\}\s*\]/g) || []).forEach(function (a) { if (!/\boffset\s*:/.test(a)) bare.push(files[f] + " " + a); });
        }
        check("fade", bare.length === 0, "each fade with one step names its place" + (bare.length ? ", but not " + bare.join(", ") : ""));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    }
    return out;
})();
