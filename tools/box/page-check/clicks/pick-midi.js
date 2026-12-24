// Picks MIDI as a person does: its tile in Add a Controller
// (Views/AddControllerView.xaml 23-90), then a slot's type bar
// (MainWindow.xaml.cs 5756-5828) to Xbox and back to MIDI. PadForge offers
// MIDI while its settings name a MIDI API (SettingsViewModel.cs 798), which
// the box sets where it has a port (model/BoxCore.cs). The controller the run
// makes is left in place, so run it on a private copy or on a board held for
// it. The notes hold PadForge's words, counts and true or false.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/AddControllerView.xaml");

    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function named(sel, name) { return qa(sel).filter(function (b) { return shows(b) && b.getAttribute("aria-label") === name; })[0]; }
    function check(line, ok, what) {
        if (!ok) throw new Error("not so: " + what);
        out.records.push({ line: line, check: what });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 90000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        await B.focusPage(true);
        var before = S.navItems().map(function (n) { return n.PadIndex; });

        S.openAddController(document.body);
        var tile = await B.waitFor(function () { return named(".type-tile", "MIDI"); }, 10000, "the MIDI tile");
        check(32, tile.classList.contains("available") && !tile.hasAttribute("aria-disabled"), "the MIDI tile can be picked");
        B.click(tile, "the MIDI tile");
        var made = await B.waitFor(function () {
            var n = S.navItems().filter(function (x) { return before.indexOf(x.PadIndex) < 0; });
            return n.length === 1 && { at: n[0].PadIndex };
        }, 15000, "the new controller");
        function type() { var p = S.padOf(made.at); return p && p.OutputType; }
        await B.waitFor(function () { return type() === "Midi"; }, 15000, "a MIDI slot");
        check(66, true, "the tile makes a MIDI controller");

        async function bar(what) {
            // A bar that has just closed does not open again for 300 ms.
            await B.sleep(500);
            var chip = await B.waitFor(function () {
                var i = S.navItems().map(function (n) { return n.PadIndex; }).indexOf(made.at);
                var c = qa(".slot-entry")[i] && qa(".slot-entry")[i].querySelector(".type-chip");
                return shows(c) && c;
            }, 10000, "the slot's type chip " + what);
            B.click(chip, "the slot's type chip " + what);
            await B.waitFor(function () { return shows(qa(".type-bar")[0]) && qa(".type-bar-choice").length > 0; }, 5000, "the type bar " + what);
        }
        await bar("on MIDI");
        check(5727, named(".type-bar-choice", "MIDI").getAttribute("aria-pressed") === "true", "the type bar lights MIDI for a MIDI slot");
        B.click(named(".type-bar-choice", "Xbox"), "Xbox in the type bar");
        await B.waitFor(function () { return type() === "Xbox"; }, 15000, "the slot as Xbox");
        await bar("on Xbox");
        var midi = named(".type-bar-choice", "MIDI");
        check(5727, midi && !midi.classList.contains("unavailable") && !midi.hasAttribute("aria-disabled"), "the type bar offers MIDI to an Xbox slot");
        B.click(midi, "MIDI in the type bar");
        await B.waitFor(function () { return type() === "Midi"; }, 15000, "the slot as MIDI again");
        check(4895, true, "the type bar changes an Xbox slot to MIDI");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
        out.notes.push("the tiles: " + qa(".type-tile").map(function (t) { return t.getAttribute("aria-label") + (t.classList.contains("available") ? "" : " (off)"); }).join(", "));
    }
    out.notes = out.notes.map(plain);
    return out;
})()
