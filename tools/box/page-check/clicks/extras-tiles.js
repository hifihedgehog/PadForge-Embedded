// Measures the status at the foot of an Extras tile (pages/extras.js tile,
// ExtraTile in ControllerIcons.xaml), with Game Telemetry on. It proves, at
// page widths from a phone's to a large screen's, that:
// - The status the box reports is shown whole, on one line or two.
// - A status of three lines and more is cut short after its second, with the
//   whole of it as the tile's tooltip.
// - With one line or two the foot stays 30 tall and the status stands inside
//   the tile, clear of the line over it.
// It turns the extra off again at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/ExtrasPage.xaml"), settings = null, was = null;
    var WIDTHS = [360, 390, 640, 768, 1024, 1280, 1366, 1440, 1680, 1920];
    function check(ok, why) { if (!ok) throw new Error(why); }
    function tile() { return document.querySelector('#page-extras .ex-tile.on:has(.ex-status:not([hidden]))'); }
    // The lines a text takes in its box, by the tops of its pieces.
    function lines(el) {
        var r = document.createRange(), tops = [];
        r.selectNodeContents(el);
        Array.prototype.forEach.call(r.getClientRects(), function (c) { if (c.width > 0 && tops.every(function (t) { return Math.abs(t - c.top) > 4; })) tops.push(c.top); });
        return tops.length;
    }
    function measure(at) {
        var t = tile(), s = t.querySelector(".ex-status"), foot = t.querySelector(".ex-foot"), line = t.querySelector(".ex-tile-line");
        var sr = s.getBoundingClientRect(), tr = t.getBoundingClientRect();
        check(Math.abs(foot.getBoundingClientRect().height - 30) < 0.6, at + ": the foot is " + foot.getBoundingClientRect().height + " tall");
        check(sr.bottom <= tr.bottom - 1 && sr.right <= tr.right - 15, at + ": the status leaves the tile");
        check(sr.top >= line.getBoundingClientRect().bottom - 0.6, at + ": the status stands on the line over it");
        return { need: s.scrollHeight, have: s.clientHeight, wide: s.scrollWidth <= s.clientWidth + 1, lines: lines(s) };
    }
    try {
        B.deadline(90000);
        settings = await B.waitFor(function () { var r = M.root(), e = r && r.Live && r.Live.Engine; return e && typeof e.EnableGameTelemetry === "boolean" && e; }, 20000, "the extras' switches");
        was = settings.EnableGameTelemetry;
        M.set(settings, "EnableGameTelemetry", true);
        location.hash = "#/extras";
        var t = await B.waitFor(tile, 15000, "a tile with a status");
        // The receiver reports its port once it listens.
        await B.waitFor(function () { return /\d/.test(settings.GameTelemetryStatus) && tile().querySelector(".ex-status").textContent === settings.GameTelemetryStatus; }, 10000, "the receiver's own status");
        var s = t.querySelector(".ex-status"), said = s.textContent;
        out.notes.push("the status reads " + said);
        var seen = [];
        for (var i = 0; i < WIDTHS.length; i++) {
            await B.viewSize(WIDTHS[i], 900);
            await B.sleep(150);
            s = tile().querySelector(".ex-status");
            s.textContent = said;
            var one = measure(WIDTHS[i]);
            check(one.need <= one.have + 1 && one.wide && one.lines <= 2, WIDTHS[i] + ": the status needs " + one.need + " and has " + one.have + ", on " + one.lines + " lines");
            // Words added one by one: a second line comes with no change of
            // the foot, and a third is cut.
            var two = null, words = said, cut = null;
            for (var n = 0; n < 60 && !cut; n++) {
                words += " 26760";
                s.textContent = words;
                var now = measure(WIDTHS[i]);
                if (now.need > now.have + 1) cut = now;
                else if (now.lines === 2) two = now;
            }
            check(two && two.have > 30 && two.have <= 40, WIDTHS[i] + ": no status stands whole on two lines");
            check(cut && cut.have === two.have, WIDTHS[i] + ": a status of three lines has " + (cut && cut.have) + " of " + (cut && cut.need));
            seen.push(WIDTHS[i] + ": " + one.lines + ", two lines are " + two.have + " tall");
            s.textContent = said + ", 26760, 26760, 26760, 26760, 26760, 26760";
            if (window.cdpShot && (window.__boxClick || {}).shot === WIDTHS[i]) { window.cdpShot(JSON.stringify({ name: "tiles" })); await B.sleep(500); }
            s.textContent = said;
        }
        check(tile().querySelector(".ex-open").title === said, "the tile's tooltip reads " + tile().querySelector(".ex-open").title);
        out.notes.push("the status's lines by width: " + seen.join("; "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            await B.viewSize();
            if (was !== null) M.set(settings, "EnableGameTelemetry", was);
        } catch (e) { out.ok = false; out.error = (out.error || "") + " clean-up: " + String(e && e.message || e); }
    }
    return out;
})()
