// Checks the Key Colors card (pages/pad-lights.js, keyColorsCard,
// PadPage.xaml 12379-12666) with a lit stand-in whose light map has a light
// for each key: a Ducky One 2 RGB stand-in, 04D9:0348, served on
// dummy_udc.0. PadForge's Ducky family finds its 132 lights, and the
// keyboard row links to them (key-lights-listing.js). The run makes the row
// a controller's device and checks, on Lights & Sound:
// - The card's head (12404-12414): Key Colors, the device chip, Reset All
//   with its tooltip, and the description. No layer chips show while the
//   slot has no shift layer (HasLayers false).
// - Other Lights (12455-12464) offers Same as Lightbar, Off and One Color on
//   the Base layer, with its tooltip. One Color shows the color box
//   (12465-12514), whose hex box taken with Enter writes BackgroundHex and
//   whose R box writes BackgroundRed. Off hides it again.
// - The picture (12517-12518) draws the map's lights, the summary
//   (12522-12523) reads No lights selected, and Apply Color and Remove Color
//   stand disabled (12641-12656).
// - The selecting buttons (12526-12560): All Keys selects every key, Clear
//   Selection clears the selection, Number Row selects its 10 keys, and
//   Select by Pressing Keys shows the hint (12519-12521) and hides it again.
//   Edge and Logo show as the map has such lights.
// - The color the selection takes (12563-12637): a swatch's color goes to
//   PaintHex and colors the selected keys, the hex box taken with Enter does
//   the same, and the G box writes PaintGreen.
// - The coloring buttons (12640-12664): Apply Color gives the selection the
//   paint, Remove Color takes it away, and Remove All Colors clears the
//   layer. Reset All (12410-12412) clears every color.
// Every write is read back on a fresh connection, and the picture's lights
// show the colors. Run it on a board with its settings copied first and put
// back after, with the stand-in served on dummy_udc.0. The run makes an Xbox
// controller with the keyboard row and deletes it at the end, whatever
// happened before, and leaves every controller it found alone. The notes
// name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false;
    var Q = String.fromCharCode(0x2019);
    // PadForge's words (Strings.resx at bb59658c8).
    var W = {
        title: "Key Colors", // 2186
        description: "Select keys on the picture, or press them on the keyboard, and give them a color. Each shift "
            + "layer can have its own colors, shown while the layer is engaged.", // 2193
        chip: "This device", // 1981
        resetAll: "Reset All", // 2400
        resetAllTip: "Remove the colors from every layer.", // 2195
        others: "Other Lights", // 2196
        othersTip: "What lights without their own color show on this layer.", // 2197
        mode: "Same as Lightbar", // 2199
        off: "Off", // 2200
        color: "One Color", // 2201
        // The page's own way out in place of Ctrl+Tab, which a browser keeps.
        hint: "Press keys to select their lights, and press a selected key again to clear it. Ctrl+Enter moves on.", // 2202
        none: "No lights selected. Click or drag on the picture to select lights.", // 2203
        selected: "Selected: {0}", // 2204
        allKeys: "All Keys", // 2205
        numberRow: "Number Row", // 2206
        fKeys: "F Keys", // 2207
        numberPad: "Number Pad", // 2208
        arrows: "Arrow Keys", // 2209
        wasd: "WASD", // 2210
        edge: "Edge", // 2211
        logo: "Logo", // 2213
        allLights: "All Lights", // 2219
        clearSelection: "Clear Selection", // 2220
        pick: "Select by Pressing Keys", // 2221
        pickTip: "While on, a key pressed with the picture in focus selects its lights, and pressing it again "
            + "clears them. Ctrl+Enter leaves the picture.", // 2222
        apply: "Apply Color", // 2223
        applyTip: "Give the selected lights the color above.", // 2224
        remove: "Remove Color", // 2225
        removeTip: "Take the selected lights" + Q + " colors away on this layer, so they show what Other Lights says.", // 2226
        clearLayer: "Remove All Colors", // 2227
        clearLayerTip: "Remove every color from this layer and set Other Lights back to how the layer starts.", // 2228
        hexTip: "Enter a six-digit hex color (RRGGBB or #RRGGBB) and press Enter or click away to apply.", // 2073
        section: "Lights & Sound" // 5294
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function standIn(r) {
        return r && r.IsOnline === true && r.VendorId === 0x04D9 && r.ProductId === 0x0348 && r.DeviceTypeKey === "Keyboard";
    }
    function card() { return document.querySelector("#pad-section-host .lights-section .key-colors-card"); }
    function buttonOf(words) {
        var c = card();
        var b = c ? Array.prototype.filter.call(c.querySelectorAll(".key-colors-buttons > button"), function (x) {
            return x.textContent.trim() === words;
        }) : [];
        if (b.length !== 1) throw new Error(b.length + " buttons read " + JSON.stringify(words));
        return b[0];
    }
    function lights() { var c = card(); return c ? Array.prototype.slice.call(c.querySelectorAll(".key-lights .key-light")) : []; }
    function count(sel) { return lights().filter(function (e) { return e.matches(sel); }).length; }
    function colored(css) { return lights().filter(function (e) { return e.classList.contains("own") && e.style.backgroundColor === css; }).length; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The card's members hold what test asks on the page's model, then on a
    // fresh connection.
    async function holds(kc, test, what, ms) {
        try {
            await B.waitFor(function () { return test(kc); }, ms || 6000, what);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": the page's model reads " + JSON.stringify({
                HasSelection: kc.HasSelection, SelectionSummary: kc.SelectionSummary, PaintHex: kc.PaintHex,
                BackgroundRule: kc.BackgroundRule, BackgroundHex: kc.BackgroundHex, PickByPressing: kc.PickByPressing
            }));
        }
        var f = await B.fresh(), o = f.obj(kc.$id);
        if (!o || !test(o)) throw new Error(what + ": a fresh connection reads otherwise");
    }
    // The layer's saved colors: how many keys hold the color hex in the
    // device's KeyLighting, read on a fresh connection, or -1 with no
    // KeyLighting text. Only the count is kept.
    async function saved(cfg, hex) {
        var f = await B.fresh(), o = f.obj(cfg.$id);
        var text = o && typeof o.KeyLighting === "string" ? o.KeyLighting : null;
        if (text === null) return -1;
        var m = text.toUpperCase().match(new RegExp(hex.toUpperCase(), "g"));
        return m ? m.length : 0;
    }
    // Types a text into a box and takes it with Enter.
    async function enter(input, text, what) {
        B.reachable(input, what);
        input.focus();
        if (document.activeElement !== input) throw new Error(what + " did not take the focus");
        input.value = text;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        await B.press(input, "Enter", what);
        await B.leave(input);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 170000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var before = S.navItems().map(function (n) { return n.PadIndex; });

        B.step("the stand-in's keyboard row");
        var rows = await B.waitFor(function () {
            var found = list(M.root().Devices.Devices).filter(standIn);
            return found.length ? found : null;
        }, 15000, "a connected keyboard row with the stand-in's IDs");
        if (rows.length !== 1) throw new Error(rows.length + " connected keyboard rows carry the stand-in's IDs, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
        if (made.length !== 1) throw new Error(made.length + " new controllers in the sidebar, not 1");
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && typeof p.SelectedDeviceCaps === "object" && p.DeviceConfig && typeof p.DeviceConfig === "object"
                && p.KeyColors && typeof p.KeyColors === "object" && p;
        }, 15000, "the controller's device facts and its Key Colors card");
        await B.waitFor(function () { return pad.SelectedDeviceCaps.keyColorsCard === true; }, 20000, "keyColorsCard on the keyboard row");
        var kc = pad.KeyColors, cfg = pad.DeviceConfig;
        await B.waitFor(function () { return kc.HasKeys === true && kc.Title === W.title; }, 10000, "the card attached to the keyboard's lights");

        // -- The card --
        B.step("the card");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (x) {
                var n = x.querySelector(".section-name");
                return n && n.textContent === W.section && shown(x);
            });
            return b.length === 1 && b[0];
        }, 10000, "the Lights & Sound button");
        // The page follows the box's tab (pages/pad.js, followsBox). A new
        // controller's tab can still move while the box settles it, and a
        // click before then is taken back by the box's answer, so the click
        // waits for the page's writes to be answered and the tab to rest
        // for a second, as a person's first click comes after the page has
        // drawn.
        var restFrom = Date.now(), lastTab = pad.SelectedConfigTab;
        await B.waitFor(function () {
            if (pad.SelectedConfigTab !== lastTab) { lastTab = pad.SelectedConfigTab; restFrom = Date.now(); }
            return window.padforge.pad.sentTab(pad) === -1 && Date.now() - restFrom >= 1000;
        }, 10000, "the controller's tab at rest");
        B.click(strip, W.section);
        await B.waitFor(function () { return strip.getAttribute("aria-checked") === "true"; }, 5000, "the Lights & Sound button pressed");
        var cd;
        try {
            cd = await B.waitFor(function () { var c = card(); return shown(c) && c; }, 10000, "the Key Colors card");
        } catch (e) {
            var c0 = card(), sec = document.querySelector("#pad-section-host .lights-section");
            var group = sec && sec.querySelector(".lights-tiles > *");
            throw new Error(String(e && e.message || e) + ": the card is " + (c0 ? "drawn, " + (shown(c0) ? "shown" : "hidden") : "not drawn")
                + ", the section " + (sec ? "drawn with " + sec.querySelectorAll(".card-border").length + " cards" : "not drawn")
                + ", the lighting group " + (group ? (shown(group) ? "shown" : "hidden") : "missing")
                + ", the facts keyColorsCard " + JSON.stringify(pad.SelectedDeviceCaps.keyColorsCard) + " hasPeripheralLighting "
                + JSON.stringify(pad.SelectedDeviceCaps.hasPeripheralLighting) + ", KeyColorsLights " + (pad.KeyColorsLights ? "sent" : "not sent")
                + ", the host holds " + JSON.stringify(Array.prototype.map.call((document.getElementById("pad-section-host") || { children: [] }).children, function (x) { return x.className; }))
                + ", the address " + location.hash + ", the strip button " + (strip.isConnected ? "in the page" : "gone") + " pressed " + strip.getAttribute("aria-checked"));
        }
        var title = one(cd, ".card-head .hero-card-title", "the card's title");
        if (title.textContent !== W.title) throw new Error("the card's title reads " + JSON.stringify(title.textContent));
        var chip = one(cd, ".card-head .card-head-chip", "the card's chip");
        if (chip.textContent.trim() !== W.chip) throw new Error("the card's chip reads " + JSON.stringify(chip.textContent));
        var all = one(cd, '.card-head button[data-ui="ResetAllButton"]', "the card's Reset All");
        if (all.textContent.trim() !== W.resetAll || all.title !== W.resetAllTip)
            throw new Error("Reset All reads " + JSON.stringify([all.textContent, all.title]));
        if (one(cd, ".card-description", "the description").textContent !== W.description)
            throw new Error("the description reads otherwise");
        var layers = one(cd, ".key-colors-layers", "the layers' panel");
        if (kc.HasLayers !== false || shown(layers)) throw new Error("the layers show with HasLayers " + JSON.stringify(kc.HasLayers));
        var picture = one(cd, ".key-lights", "the picture");
        await B.waitFor(function () { return lights().length > 0; }, 10000, "the picture's lights");
        var drawn = lights().length;
        if (picture.getAttribute("aria-label") !== W.title) throw new Error("the picture is named " + JSON.stringify(picture.getAttribute("aria-label")));
        var summary = one(cd, ".key-colors-summary", "the summary");
        if (summary.textContent !== W.none) throw new Error("the summary reads " + JSON.stringify(summary.textContent));
        var hint = one(cd, ".key-colors-hint", "the hint");
        if (shown(hint)) throw new Error("the hint shows with Select by Pressing Keys off");
        var apply = buttonOf(W.apply), remove = buttonOf(W.remove), clearLayer = buttonOf(W.clearLayer);
        if (!apply.disabled || !remove.disabled || clearLayer.disabled)
            throw new Error("Apply Color, Remove Color and Remove All Colors stand " + JSON.stringify([apply.disabled, remove.disabled, clearLayer.disabled]) + " disabled");
        if (apply.title !== W.applyTip || remove.title !== W.removeTip || clearLayer.title !== W.clearLayerTip)
            throw new Error("the coloring buttons' tooltips read otherwise");
        [W.allKeys, W.numberRow, W.fKeys, W.numberPad, W.arrows, W.wasd, W.allLights, W.clearSelection].forEach(function (w) {
            if (!shown(buttonOf(w))) throw new Error(w + " does not show");
        });
        var edgeShown = shown(buttonOf(W.edge)), logoShown = shown(buttonOf(W.logo));
        if (edgeShown !== (kc.HasEdge === true) || logoShown !== (kc.HasLogo === true))
            throw new Error("Edge and Logo show " + JSON.stringify([edgeShown, logoShown]) + " with HasEdge and HasLogo " + JSON.stringify([kc.HasEdge, kc.HasLogo]));
        var toggle = buttonOf(W.pick);
        if (!shown(toggle) || toggle.title !== W.pickTip || toggle.getAttribute("aria-pressed") !== "false")
            throw new Error("Select by Pressing Keys reads otherwise");
        out.notes.push("the card: title, chip, Reset All, description, no layer chips, " + drawn + " lights in the picture, "
            + "the summary, the selecting buttons with Edge " + edgeShown + " and Logo " + logoShown + ", Apply Color and Remove Color disabled");
        out.records.push({ line: 12517, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: the card shows for the keyboard row with its title Key Colors, the device chip, the description and the picture of the keyboard's " + drawn + " lights named Key Colors, the summary reads PadForge's No lights selected, and Apply Color and Remove Color stand disabled" });

        // -- Other Lights --
        B.step("Other Lights");
        var others = one(cd, ".key-colors-others select", "Other Lights' box");
        var words = Array.prototype.map.call(others.options, function (o) { return o.textContent; });
        if (JSON.stringify(words) !== JSON.stringify([W.mode, W.off, W.color]))
            throw new Error("Other Lights offers " + JSON.stringify(words));
        if (others.getAttribute("data-tip") !== W.othersTip) throw new Error("Other Lights' tooltip reads otherwise");
        var rule0 = kc.BackgroundRule;
        var bg = one(cd, ".key-colors-background", "the color Other Lights shows");
        if (shown(bg)) throw new Error("the color box shows with Other Lights at " + JSON.stringify(rule0));
        await B.comboPick(others, function (o) { return o.textContent === W.color; }, "Other Lights");
        await holds(kc, function (o) { return o.BackgroundRule === "Color" && o.BackgroundIsColor === true; }, "Other Lights at One Color");
        await B.waitFor(function () { return shown(bg); }, 3000, "the color box");
        await enter(one(bg, "input.lightbar-hex", "the background's hex box"), "#204060", "the background's hex box");
        await holds(kc, function (o) { return o.BackgroundHex === "204060"; }, "BackgroundHex 204060");
        var rbox = one(bg, ".lighting-rgb-line input.dz-value-edit-tight", "the background's R box");
        await B.typeThenLeave(rbox, "200", "the background's R box");
        await holds(kc, function (o) { return o.BackgroundRed === 200 && o.BackgroundHex === "C84060"; }, "BackgroundRed 200");
        await B.comboPick(one(cd, ".key-colors-others select", "Other Lights' box"), function (o) { return o.textContent === W.off; }, "Other Lights");
        await holds(kc, function (o) { return o.BackgroundRule === "Off" && o.BackgroundIsColor === false; }, "Other Lights at Off");
        await B.waitFor(function () { return !shown(bg); }, 3000, "the color box to hide");
        out.notes.push("Other Lights: three items on Base, One Color showed the color box, #204060 taken with Enter, R 200, Off hid it");
        out.records.push({ line: 12458, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Other Lights offers Same as Lightbar, Off and One Color on the Base layer with PadForge's tooltip, and a pick writes the card's BackgroundRule, read back on a fresh connection" });
        out.records.push({ line: 12492, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: with Other Lights at One Color the color box shows, #204060 typed into its hex box and taken with Enter wrote BackgroundHex 204060, and 200 in its R box wrote BackgroundRed, read back on a fresh connection as C84060. Off hid the box" });

        // -- Selecting and coloring --
        B.step("All Keys and a swatch");
        B.click(buttonOf(W.allKeys), W.allKeys);
        await holds(kc, function (o) { return o.HasSelection === true && /^Selected: \d+$/.test(o.SelectionSummary); }, "the keys selected");
        var keys = Number(/\d+/.exec(kc.SelectionSummary)[0]);
        await B.waitFor(function () { return summary.textContent === W.selected.replace("{0}", String(keys)) && !apply.disabled && !remove.disabled; }, 3000, "the summary and the coloring buttons");
        await B.waitFor(function () { return count(".selected") === keys; }, 3000, "the picture's selected keys");
        var swatch = Array.prototype.filter.call(one(cd, ".key-colors-paint", "the paint box").querySelectorAll(".lightbar-swatch"), function (s) { return s.title === "#00FF00"; })[0];
        if (!swatch) throw new Error("no #00FF00 swatch in the paint box");
        await realClick(swatch, "the #00FF00 swatch");
        await holds(kc, function (o) { return o.PaintHex === "00FF00"; }, "PaintHex 00FF00");
        await B.waitFor(function () { return colored("rgb(0, 255, 0)") === keys; }, 5000, "the keys green in the picture");
        var green = await saved(cfg, "00FF00");
        if (green < 1) throw new Error("the device's KeyLighting holds the swatch's color " + green + " times");
        out.notes.push("All Keys selected " + keys + " keys, the #00FF00 swatch colored all " + keys + " green in the picture, and KeyLighting holds it");
        out.records.push({ line: 12527, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: All Keys selected the keyboard's " + keys + " keys, the summary read Selected: " + keys + ", the picture outlined them, and Apply Color and Remove Color went enabled, read back on a fresh connection" });

        B.step("the paint's hex box and G box");
        var paintBox = one(cd, ".key-colors-paint", "the paint box");
        await enter(one(paintBox, "input.lightbar-hex", "the paint's hex box"), "FF00FF", "the paint's hex box");
        await holds(kc, function (o) { return o.PaintHex === "FF00FF"; }, "PaintHex FF00FF");
        await B.waitFor(function () { return colored("rgb(255, 0, 255)") === keys; }, 5000, "the keys magenta in the picture");
        var gbox = paintBox.querySelectorAll(".lighting-rgb-line input.dz-value-edit-tight")[1];
        if (!gbox) throw new Error("no G box in the paint box");
        await B.typeThenLeave(gbox, "128", "the paint's G box");
        await holds(kc, function (o) { return o.PaintGreen === 128 && o.PaintHex === "FF80FF"; }, "PaintGreen 128");
        await B.waitFor(function () { return colored("rgb(255, 128, 255)") === keys; }, 5000, "the keys pink in the picture");
        out.records.push({ line: 12615, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: FF00FF typed into the paint's hex box and taken with Enter wrote PaintHex and colored the " + keys + " selected keys in the picture, read back on a fresh connection" });
        out.records.push({ line: 12572, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: a press on the #00FF00 swatch wrote PaintHex 00FF00 and colored the " + keys + " selected keys green in the picture and in the device's KeyLighting, read back on a fresh connection" });
        out.records.push({ line: 12629, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: 128 in the paint's G box wrote PaintGreen and PaintHex FF80FF and recolored the selected keys, read back on a fresh connection" });

        B.step("Clear Selection, Number Row, Apply and Remove");
        B.click(buttonOf(W.clearSelection), W.clearSelection);
        await holds(kc, function (o) { return o.HasSelection === false && o.SelectionSummary === W.none; }, "the selection cleared");
        await B.waitFor(function () { return count(".selected") === 0 && apply.disabled && remove.disabled; }, 3000, "no key selected in the picture");
        await realClick(swatch, "the #00FF00 swatch");
        await holds(kc, function (o) { return o.PaintHex === "00FF00"; }, "PaintHex 00FF00 with no selection");
        await B.sleep(600);
        if (colored("rgb(255, 128, 255)") !== keys) throw new Error("a paint with no selection recolored keys");
        B.click(buttonOf(W.numberRow), W.numberRow);
        await holds(kc, function (o) { return o.SelectionSummary === W.selected.replace("{0}", "10"); }, "the number row selected");
        // One key picked shows its color in the paint, and ten keep it (ShowOneLightsColor).
        B.click(apply, W.apply);
        await B.waitFor(function () { return colored("rgb(0, 255, 0)") === 10 && colored("rgb(255, 128, 255)") === keys - 10; }, 5000, "the number row green");
        B.click(remove, W.remove);
        await B.waitFor(function () { return colored("rgb(0, 255, 0)") === 0 && colored("rgb(255, 128, 255)") === keys - 10; }, 5000, "the number row's colors taken away");
        var pink = await saved(cfg, "FF80FF");
        if (pink < 1) throw new Error("the device's KeyLighting holds the pink " + pink + " times");
        out.notes.push("Clear Selection, a paint with nothing selected changed no key, Number Row selected 10, Apply Color colored them, Remove Color took it away");
        out.records.push({ line: 12553, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Clear Selection cleared the selection, the summary read No lights selected again, and Apply Color and Remove Color went disabled, read back on a fresh connection" });
        out.records.push({ line: 12530, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Number Row selected its 10 keys, the summary read Selected: 10, read back on a fresh connection" });
        out.records.push({ line: 12641, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Apply Color gave the 10 selected keys the paint, 00FF00, in the picture" });
        out.records.push({ line: 12649, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Remove Color took the 10 selected keys' colors away, and the other keys kept theirs" });

        B.step("Select by Pressing Keys");
        B.click(toggle, W.pick);
        await holds(kc, function (o) { return o.PickByPressing === true; }, "PickByPressing on");
        await B.waitFor(function () { return shown(hint) && hint.textContent === W.hint && toggle.getAttribute("aria-pressed") === "true"; }, 3000, "the hint");
        B.click(toggle, W.pick);
        await holds(kc, function (o) { return o.PickByPressing === false; }, "PickByPressing off");
        await B.waitFor(function () { return !shown(hint) && toggle.getAttribute("aria-pressed") === "false"; }, 3000, "the hint to hide");
        out.records.push({ line: 12555, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Select by Pressing Keys with PadForge's tooltip turned the card's PickByPressing on and showed the hint in PadForge's words, and off again, read back on a fresh connection" });

        B.step("Remove All Colors and Reset All");
        B.click(clearLayer, W.clearLayer);
        await B.waitFor(function () { return count(".own") === 0; }, 5000, "no key colored after Remove All Colors");
        if (await saved(cfg, "FF80FF") !== 0) throw new Error("the device's KeyLighting still holds the pink after Remove All Colors");
        B.click(buttonOf(W.allKeys), W.allKeys);
        await holds(kc, function (o) { return o.HasSelection === true; }, "the keys selected again");
        B.click(apply, W.apply);
        await B.waitFor(function () { return colored("rgb(0, 255, 0)") === keys; }, 5000, "the keys green again");
        await realClick(one(card(), '.card-head button[data-ui="ResetAllButton"]', "the card's Reset All"), "Reset All");
        await B.waitFor(function () { return count(".own") === 0; }, 5000, "no key colored after Reset All");
        if (await saved(cfg, "00FF00") !== 0) throw new Error("the device's KeyLighting still holds the green after Reset All");
        out.notes.push("Remove All Colors cleared the layer, and Reset All cleared every color");
        out.records.push({ line: 12657, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Remove All Colors with PadForge's tooltip took every key's color away on the layer, in the picture and in the device's KeyLighting" });
        out.records.push({ line: 12410, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: Reset All in the card's head with PadForge's tooltip took every color away, in the picture and in the device's KeyLighting" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
