// Picks presets in the header's Preset list (pages/pad.js, PadPage.xaml
// 2366-2430) on slots with no device, and checks what the page then shows:
// - The list offers each preset under PadForge's name for it.
// - A click on the item sends the slot's ProfileId, which the box keeps.
// - The picture is the art PadForge has for the preset in 2D and in 3D
//   (ResolveAssetFolders, HMaestroProfileCatalog.cs 1136-1220), and for a
//   preset without art of its own the schematic of its sticks and buttons.
// - No line of the page says that the box refuses the preset.
// It makes the slots it needs over the page's own calls and deletes them at
// the end. --set '{"type":T,"ids":[...]}' runs one type with the ids given.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var bad = 0;
    var ALL = [
        ["Extended", [["steam-deck-composite", "STEAMDECK", "steamdeck"], ["steam-deck", "STEAMDECK", "steamdeck"],
            ["steam-controller-composite", "STEAMCONTROLLER", "steamcontroller"], ["steam-controller", "STEAMCONTROLLER", "steamcontroller"],
            ["steam-controller-2", "STEAMCONTROLLER2", "steamcontroller2"],
            ["sinput"], ["joypad-steam-input"], ["genesis-nso-usb"], ["n64-nso-usb"], ["snes-nso-usb"], ["joycon-l-usb"], ["joycon-r-usb"]]],
        ["Nintendo", [["switch2-pro-controller-composite", "SWITCH2PRO", "switch2pro"], ["switch-pro", "SWITCHPRO", "switchpro"]]],
        ["PlayStation", [["dualshock-3-full", "DS3", "ds3"], ["dualshock-3", "DS3", "ds3"]]],
        ["Xbox", [["xbox-one-s-full", "XBOXONE", "xboxseries"]]]];
    function list(v) { return Array.isArray(v) ? v : []; }
    function view2D() { var r = M.root(), s = r && r.Main && r.Main.Settings; return !!(s && s.Use2DControllerView === true); }
    function plain(s) { return String(s).replace(/[^\x20-\x7e]/g, "?"); }
    function check(name, ok, got) {
        if (!ok) { bad++; out.notes.push("FAIL " + name + (got === undefined ? "" : ": " + plain(JSON.stringify(got)))); }
        return ok;
    }
    function art(folder) {
        var a = Array.prototype.slice.call(document.querySelectorAll(".pv-stage img")).filter(function (i) { return (i.getAttribute("src") || "").indexOf("2DModels/" + folder + "/") >= 0; });
        return a.length > 0 && a.every(function (i) { return i.complete && i.naturalWidth > 0; });
    }
    // The browser keeps 250 of these unless told otherwise.
    performance.setResourceTimingBufferSize(4000);
    // A bundle's file is its key and a part of its sum, a dash between
    // (pack3d.py), and a finish adds a dot and its id to the key.
    function bundle(key) {
        return performance.getEntriesByType("resource").some(function (e) { return new RegExp("/" + key + "[./-]", "i").test(e.name); });
    }
    async function see2D(on) {
        if (view2D() === on) return;
        var t = await B.waitFor(function () { var b = document.querySelector(".pv-toggle"); return b && b.getBoundingClientRect().height > 0 && b; }, 10000, "the 2D and 3D button");
        B.click(t, "the 2D and 3D button");
        await B.waitFor(function () { return view2D() === on; }, 25000, "the other view");
    }
    async function shot(name) { window.cdpShot(JSON.stringify({ name: name })); await B.sleep(700); }

    var made = [], first2D = null;
    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems) && Array.isArray(r.Pads); }, 20000, "the graph");
        window.BoxShell.expectMove(false);
        for (var t = 0; t < ALL.length; t++) {
            var type = ALL[t][0], rows = ALL[t][1];
            if (args.type && args.type !== type) continue;
            if (args.ids) rows = rows.filter(function (r) { return args.ids.indexOf(r[0]) >= 0; });
            B.step("a " + type + " slot");
            var before = S.navItems().map(function (n) { return n.PadIndex; });
            M.invoke(M.root(), "CreateController", { Type: type, Device: null });
            await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 45000, "the " + type + " controller");
            var pi = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (i) { return before.indexOf(i) < 0; })[0];
            made.push(pi);
            location.hash = "#/pad/" + (pi + 1);
            await B.waitFor(function () { var p = S.padOf(pi); return p && p.OutputType === type && list(p.PresetChoices).length > 0; }, 60000, "the slot's presets");
            var combo = await B.waitFor(function () {
                var c = document.querySelector(".pad-preset select.pad-preset-combo");
                // Less those that the box's port can never hold (left-out.js).
                var pad = S.padOf(pi), left = list(pad.PresetsLeftOut);
                return c && c.boxCombo && c.options.length === list(pad.PresetChoices).filter(function (x) { return left.indexOf(x.Id) < 0; }).length && c;
            }, 30000, "the Preset list");
            out.notes.push(type + ": " + combo.options.length + " presets in the list");
            for (var i = 0; i < rows.length; i++) {
                var id = rows[i][0], two = rows[i][1], three = rows[i][2];
                B.step(id);
                var choice = list(S.padOf(pi).PresetChoices).filter(function (c) { return c && c.Id === id; });
                if (!check(id + " is offered once", choice.length === 1, choice.length)) continue;
                combo = document.querySelector(".pad-preset select.pad-preset-combo");
                var words = S.padOf(pi).ProfileId === id ? choice[0].Name
                    : await B.comboPick(combo, function (o) { return o.value === id; }, "the Preset list");
                check(id + " stands under PadForge's name", words === choice[0].Name, words);
                await B.waitFor(function () { return S.padOf(pi).ProfileId === id; }, 25000, "the box to take " + id);
                await B.sleep(600);
                var kept = S.padOf(pi).ProfileId === id;
                check("the box keeps " + id, kept, S.padOf(pi).ProfileId);
                var seen = [];
                if (two) {
                    if (first2D === null) first2D = view2D();
                    await see2D(true);
                    var ok2 = await B.waitFor(function () { return art(two); }, 25000, "the 2D art " + two).catch(function () { return false; });
                    check(id + " draws " + two + " in 2D", !!ok2);
                    await shot(id + "-2d");
                    await see2D(false);
                    var ok3 = await B.waitFor(function () { return bundle(three) && document.querySelector(".pv-stage canvas"); }, 25000, "the 3D model " + three).catch(function () { return false; });
                    check(id + " draws " + three + " in 3D", !!ok3);
                    await B.sleep(900);
                    await shot(id + "-3d");
                    seen.push(two + " in 2D", three + " in 3D");
                } else {
                    await B.sleep(500);
                    await shot(id);
                    var stage = document.querySelector(".pv-stage");
                    seen.push(stage ? "stage with " + stage.querySelectorAll("img").length + " pictures, " + stage.querySelectorAll("canvas").length + " canvases, " + stage.querySelectorAll("svg").length + " drawings" : "no stage");
                }
                var text = document.body.innerText;
                check("no line refuses " + id, !/refus|Steam runs|not present/i.test(text), (text.match(/.{0,60}(refus|Steam runs|not present).{0,60}/i) || [])[0]);
                out.notes.push("ok " + id + " \"" + plain(choice[0].Name) + "\": " + seen.join(", "));
            }
        }
        out.notes.push(bad ? bad + " of the checks failed" : "every check passed");
        out.ok = bad === 0;
    } catch (e) {
        out.error = plain(e && e.message || e);
    } finally {
        try { if (first2D !== null) await see2D(first2D); } catch (e) { out.notes.push("the 2D and 3D choice was not put back"); }
        made.reverse().forEach(function (p) { M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: p }); });
        await B.sleep(1500);
    }
    return out;
})()
