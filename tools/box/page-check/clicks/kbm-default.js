// A Keyboard + Mouse controller with nothing picked, on the page
// (Views/PadPage.xaml, KbmDeviceBar 4327-4411, and the mapping table). The
// box gives an empty pick its default keyboard and mouse
// (model/KbmDefaults.cs).
//
// Add a Controller on Home makes the controller. Both pickers must read
// PadForge's Default (Pad_Audio_OutputPath_Auto), hold it as the empty
// value, carry the box's tooltip and show the default models' chips. The
// table must leave out the rows the box names (KbmRowsLeftOut): a media
// key's and the tilt wheel's, while the fifth mouse button's row shows. Then
// a mouse with three buttons is picked and the fifth button's row goes, the
// surface mode Keyboard Only hides the mouse's rows and picker, and both are
// put back. The controller is left in place, so run it on a private copy or
// on a board held for it.
// The notes hold PadForge's words, counts and true or false.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function note(ok, what) {
        out.notes.push((ok ? "ok " : "WRONG ") + what);
        if (!ok) out.wrong = (out.wrong || 0) + 1;
    }

    try {
        B.deadline(args.limitMs || 110000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems);
        }, 20000, "the graph's controllers");
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        if (args.click === true) {
            // The tile a person presses, by PadForge's own word on it.
            var tile = await B.waitFor(function () {
                return qa("button").filter(function (b) { return shows(b) && b.textContent.trim().indexOf("Keyboard + Mouse") >= 0; })[0];
            }, 10000, "the Keyboard + Mouse tile");
            B.click(tile, "the Keyboard + Mouse tile");
        } else {
            M.invoke(M.root(), "CreateController", { Type: "KeyboardMouse", Device: null });
        }
        var pi = await B.waitFor(function () {
            var n = S.navItems().filter(function (x) { return before.indexOf(x.PadIndex) < 0; });
            return n.length === 1 && { at: n[0].PadIndex };
        }, 15000, "the new controller");
        pi = pi.at;
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && p.OutputType === "KeyboardMouse" && p.KbmConfig && p; }, 15000, "its pad");
        await B.focusPage(true);
        location.hash = "#/pad/" + (pi + 1);
        var first = await B.waitFor(function () { var b = q(".section-strip-button"); return shows(b) && b; }, 15000, "the section strip");
        B.click(first, "the first section");
        // The list, where the rows are.
        var listView = await B.waitFor(function () {
            return qa(".pm-headrow .segment").filter(function (b) { return b.textContent === "List" && shows(b); })[0];
        }, 10000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");
        await B.waitFor(function () { return shows(q(".pm-listhead")); }, 10000, "the list's head");
        pad = S.padOf(pi);
        function foot() {
            return qa("#page-pad .pv-kbm").filter(shows)[0];
        }
        await B.waitFor(foot, 15000, "the pickers under the list");
        function half(i) { return qa(".pv-kbm-half", foot())[i]; }
        function reads(i) { return B.comboShows(q("select", half(i))); }
        function chips(i) { return qa(".pv-kbm-chip", half(i)).map(function (c) { return c.textContent; }).join(", "); }
        function labels() { return qa("#page-pad .pm-row").filter(shows).map(function (r) { return (q(".pm-name", r) || r).textContent.trim(); }); }
        await B.waitFor(function () { return labels().length > 20; }, 10000, "the table's rows");

        note(reads(0) === "Default" && reads(1) === "Default", "the pickers read " + reads(0) + " and " + reads(1));
        note(q("select", half(0)).value === "" && q("select", half(1)).value === "", "both hold the empty pick");
        note(pad.KbmConfig.KeyboardDevice === "" && pad.KbmConfig.MouseDevice === "", "the box's picks are empty");
        note(/Lock Lights/.test(chips(0)) && !/Media/.test(chips(0)), "the keyboard's chips: " + chips(0));
        note(/5/.test(chips(1)) && /Wheel/.test(chips(1)), "the mouse's chips: " + chips(1));
        note(/Default is a plain keyboard\./.test(q("select", half(0)).getAttribute("data-tip") || "")
            && /Default is a plain mouse\./.test(q("select", half(1)).getAttribute("data-tip") || ""), "the tooltips are the box's");

        var left = pad.KbmRowsLeftOut, all = pad.Mappings;
        note(Array.isArray(left) && left.length > 0, "the box leaves out " + (left && left.length) + " of " + all.length + " rows");
        function name(target) { var r = pad.Mappings.filter(function (m) { return m.TargetSettingName === target; })[0]; return r && r.TargetLabel; }
        var five = name("KbmMBtn4"), tilt = name("KbmScrollH"), mute = name("KbmKeyAD"), shift = name("KbmKeyA0"), move = name("KbmMouseX");
        var now = labels();
        note(now.length === all.length - left.length, "the table shows " + now.length + " rows");
        note(now.indexOf(tilt) < 0 && now.indexOf(mute) < 0, plain(tilt) + " and " + plain(mute) + " are out");
        note(now.indexOf(five) >= 0 && now.indexOf(shift) >= 0 && now.indexOf(move) >= 0, plain(five) + ", " + plain(shift) + " and " + plain(move) + " show");

        // A mouse of three buttons.
        M.set(pad, "KbmMouseDevice", "logitech-usb-optical-mouse");
        await B.waitFor(function () { return labels().indexOf(five) < 0; }, 10000, "the fifth button's row to go");
        note(true, "with a three-button mouse picked, " + plain(five) + " is out, chips " + chips(1) + ", the picker reads " + reads(1));
        M.set(pad, "KbmMouseDevice", "");
        await B.waitFor(function () { return labels().indexOf(five) >= 0 && reads(1) === "Default"; }, 10000, "the default mouse again");
        note(true, "back on Default the row shows");

        // One half alone.
        M.set(pad, "KbmSurfaces", "KeyboardOnly");
        await B.waitFor(function () { return labels().indexOf(move) < 0 && !shows(half(1)); }, 10000, "the mouse's rows and picker to go");
        note(labels().indexOf(shift) >= 0, "Keyboard Only leaves " + labels().length + " rows and one picker");
        M.set(pad, "KbmSurfaces", "Both");
        await B.waitFor(function () { return labels().indexOf(move) >= 0; }, 10000, "the mouse's rows again").catch(function (e) { note(false, e.message); });
        out.ok = !out.wrong;
    } catch (e) {
        out.ok = false;
        out.error = plain(e && e.message || e);
    }
    out.notes = out.notes.map(plain);
    return out;
})()
