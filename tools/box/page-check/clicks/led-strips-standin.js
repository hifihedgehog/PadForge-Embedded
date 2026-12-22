// Checks the LED Strips card (pages/pad-lights.js, ledStripsCard and
// stripRow, PadPage.xaml 12321-12358) with a lit stand-in whose light map
// lists strips: a Corsair LS100 Lighting Kit stand-in, 1B1C:0C1E, served on
// dummy_udc.0. The box lists its HID collection (shims/BoxHidDevices.cs),
// PadForge's Corsair family finds it, two headers of at most 138 LEDs each
// (CorsairLightingNodeLighting.cs 125, 135-140 and 156-157), and with no
// mouse or keyboard row to reach it the unit gets a unit row of its own
// (InputManager.PeripheralRows.cs 90-140, PeripheralUnitRow.cs). The run
// makes that row a controller's device and checks:
// - The device facts carry ledStripsCard, as SyncLedStripsCard shows the
//   card for a map with strips (PadPage.xaml.cs 5470-5484), and LedStrips
//   holds a row per header, Header 1 and Header 2, each at most 138 and at
//   0, read on a fresh connection as well.
// - Lights & Sound shows the card: its title with its tooltip, the device
//   chip and Reset All with its tooltip (12331-12342), then a row per
//   header with its label, a number box from 0 to 138 named for the header
//   with its tooltip, and the header's reset named for it (12346-12353).
// - A count typed into Header 1's box and taken with Enter writes the row's
//   Leds, and the box keeps the focus, since the rows of the same strips
//   stay (LedStripsCardViewModel.cs 29-40). A count over the header's most
//   reads as 138 (81-91). The row's reset sets 0 (ResetCountCommand, 66).
//   Counts on both headers, then Reset All, read 0 on both
//   (ResetLedStripCountsCommand, DeviceSlotConfig.cs 1997-1999). Every
//   write is read back on a fresh connection, and the number box shows
//   it. The controller lights the stand-in, and a count sizes the
//   header's lights in the picture it paints (UserEffectsDispatcher.cs
//   3450-3451, HidLightingBackend.cs 1506-1512): with 30 on Header 1 the
//   box logged 31 lights. A box busy with the new controller
//   answered that first count after the page's settle, the case
//   pages/pad-kit.js settle waits for.
// Run it on a board with its settings copied first and put back after. The
// run makes an Xbox controller with the unit row and deletes it at the end,
// whatever happened before, and leaves every controller it found alone. The
// notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false;
    // PadForge's words (Strings.resx at bb59658c8).
    var W = {
        title: "LED Strips", // 2187
        description: "How many LEDs each addressable header drives. With a count, each LED takes its own color. "
            + "At 0, the header lights without one.", // 2188
        header: "Header {0}", // 2189
        tip: "The number of LEDs on what is plugged into this header. Leave it at 0 if you do not know.", // 2190
        resetAllTip: "Reset the LED count of every header", // 2191
        resetAll: "Reset All", // 2400
        chip: "This device", // 1981
        reset: "Reset {0}", // 2087
        section: "Lights & Sound" // 5294
    };
    // An LS100's headers and the most LEDs each takes
    // (CorsairLightingNodeLighting.cs 125 and 156-157).
    var HEADERS = 2, MOST = 138;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    // A unit row: the synthetic vendor and product every unit row carries
    // (PeripheralUnitRow.cs 41-42 and 128-129) and its type's key
    // (PeripheralUnitRow.cs 136, DeviceTypeGlyph.cs 118).
    function unitRow(r) {
        return r && r.IsOnline === true && r.VendorId === 0x5046 && r.ProductId === 0x4C55 && r.DeviceTypeKey === "PeripheralLighting";
    }
    function headerName(n) { return W.header.replace("{0}", String(n + 1)); }
    function card() { return document.querySelector("#pad-section-host .lights-section .led-strips-card"); }
    function rowEls() {
        var c = card();
        return c ? Array.prototype.slice.call(c.querySelectorAll(".led-strips-rows > .setting-row")) : [];
    }
    function inputOf(n) { var e = rowEls()[n]; return e ? e.querySelector(".led-strip-box input") : null; }
    function rowsOf(pi) {
        var p = S.padOf(pi);
        return p && p.LedStrips && typeof p.LedStrips === "object" ? list(p.LedStrips.Rows) : [];
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    // Header n's Leds holds want on the page's model, then on a fresh
    // connection, and its box shows it.
    async function leds(pi, n, want, what) {
        try {
            await B.waitFor(function () { var r = rowsOf(pi)[n]; return !!r && r.Leds === want; }, 6000, what);
        } catch (e) {
            var r = rowsOf(pi)[n];
            throw new Error(String(e && e.message || e) + ": the page's model reads " + JSON.stringify(r && r.Leds));
        }
        var f = await B.fresh(), o = f.obj(rowsOf(pi)[n].$id);
        if (!o || o.Leds !== want) throw new Error(what + ": a fresh connection reads " + JSON.stringify(o && o.Leds));
        try {
            await B.waitFor(function () { var i = inputOf(n); return !!i && i.value === String(want); }, 3000, what + " in the box");
        } catch (e) {
            var i = inputOf(n), c = card();
            throw new Error(String(e && e.message || e) + ": the box shows " + JSON.stringify(i && i.value) + ", the card "
                + (c ? (shown(c) ? "shows" : "is hidden") : "is gone") + " with " + rowEls().length + " rows, the focus "
                + (document.activeElement === i ? "in the box" : "elsewhere") + ", the page's model reads "
                + JSON.stringify(rowsOf(pi).map(function (r) { return r && r.Leds; })));
        }
    }
    // Types a count into header n's box and takes it with Enter.
    async function enter(n, text, what) {
        var input = inputOf(n);
        if (!input) throw new Error("no box for " + what);
        B.reachable(input, what);
        input.focus();
        if (document.activeElement !== input) throw new Error(what + " did not take the focus");
        input.value = text;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
        await B.press(input, "Enter", what);
        return input;
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        var before = S.navItems().map(function (n) { return n.PadIndex; });

        // -- The box's side --
        // The box finds a HID device with no input of its own at its next
        // walk, at most 30 s apart (PeripheralOutputHost.RescanMs), and the
        // row opens once the unit stood unreached for 5 s
        // (PeripheralLinker.cs 639).
        B.step("the stand-in's unit row");
        var t0 = Date.now();
        var units;
        try {
            units = await B.waitFor(function () {
                var found = list(M.root().Devices.Devices).filter(unitRow);
                return found.length ? found : null;
            }, 75000, "a connected unit row");
        } catch (e) {
            var online = list(M.root().Devices.Devices).filter(function (r) { return r && r.IsOnline === true; });
            throw new Error(String(e && e.message || e) + ": connected rows of the PeripheralLighting type "
                + online.filter(function (r) { return r.DeviceTypeKey === "PeripheralLighting"; }).length + ", with 5046:4C55 "
                + online.filter(function (r) { return r.VendorId === 0x5046 && r.ProductId === 0x4C55; }).length);
        }
        out.notes.push("connected unit rows: " + units.length + ", found " + Math.round((Date.now() - t0) / 1000) + " s into the run");
        if (units.length !== 1) throw new Error(units.length + " connected unit rows, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(units[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
        if (made.length !== 1) throw new Error(made.length + " new controllers in the sidebar, not 1");
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && typeof p.SelectedDeviceCaps === "object" && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device facts");
        try {
            await B.waitFor(function () { return pad.SelectedDeviceCaps.ledStripsCard === true; }, 20000, "ledStripsCard on the unit row");
        } catch (e) {
            var c = pad.SelectedDeviceCaps;
            throw new Error("ledStripsCard reads " + JSON.stringify(c.ledStripsCard) + ", hasPeripheralLighting "
                + JSON.stringify(c.hasPeripheralLighting) + ", keyColorsCard " + JSON.stringify(c.keyColorsCard));
        }
        if (pad.SelectedDeviceCaps.hasPeripheralLighting !== true) throw new Error("hasPeripheralLighting reads " + JSON.stringify(pad.SelectedDeviceCaps.hasPeripheralLighting));
        var rows = await B.waitFor(function () { var r = rowsOf(pi); return r.length === HEADERS && r; }, 10000, "a row per header in LedStrips");
        rows.forEach(function (r, n) {
            if (r.Label !== headerName(n) || r.Maximum !== MOST || r.Leds !== 0)
                throw new Error("header " + (n + 1) + "'s row reads " + JSON.stringify({ Label: r.Label, Maximum: r.Maximum, Leds: r.Leds }));
            if (list(r.$commands).indexOf("ResetCountCommand") < 0) throw new Error("header " + (n + 1) + "'s row offers no ResetCountCommand");
        });
        if (list(pad.DeviceConfig.$commands).indexOf("ResetLedStripCountsCommand") < 0)
            throw new Error("the device config offers no ResetLedStripCountsCommand");
        var f = await B.fresh();
        var fcaps = f.get(pad.$id, "SelectedDeviceCaps"), frows = rows.map(function (r) { return f.obj(r.$id); });
        if (!fcaps || fcaps.ledStripsCard !== true) throw new Error("a fresh connection reads ledStripsCard otherwise");
        if (frows.some(function (r, n) { return !r || r.Label !== headerName(n) || r.Maximum !== MOST || r.Leds !== 0; }))
            throw new Error("a fresh connection reads the headers' rows otherwise");
        out.notes.push("ledStripsCard true, hasPeripheralLighting true, keyColorsCard " + (pad.SelectedDeviceCaps.keyColorsCard === true)
            + ", LedStrips rows " + rows.length + " at most " + MOST + ", read again on a fresh connection");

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
        B.click(strip, W.section);
        var cd = await B.waitFor(function () { var c = card(); return shown(c) && c; }, 10000, "the LED Strips card");
        var title = one(cd, ".card-head .hero-card-title", "the card's title");
        if (title.textContent !== W.title || title.title !== W.description)
            throw new Error("the card's title reads " + JSON.stringify([title.textContent, title.title]));
        var chip = one(cd, ".card-head .card-head-chip", "the card's chip");
        if (chip.textContent.trim() !== W.chip) throw new Error("the card's chip reads " + JSON.stringify(chip.textContent));
        var all = one(cd, '.card-head button[data-ui="ResetAllButton"]', "the card's Reset All");
        if (all.textContent.trim() !== W.resetAll || all.title !== W.resetAllTip)
            throw new Error("Reset All reads " + JSON.stringify([all.textContent, all.title]));
        var els = await B.waitFor(function () { var e = rowEls(); return e.length === HEADERS && e; }, 5000, "a row on the card per header");
        els.forEach(function (e, n) {
            var name = headerName(n);
            var label = one(e, ".dz-label", "header " + (n + 1) + "'s label");
            var box = one(e, '.led-strip-box[data-ui="NumberBox"]', "header " + (n + 1) + "'s box");
            var input = one(box, "input", "header " + (n + 1) + "'s box's text");
            var reset = one(e, 'button[data-ui="SettingResetButton"]', "header " + (n + 1) + "'s reset");
            if (label.textContent !== name) throw new Error("header " + (n + 1) + "'s label reads " + JSON.stringify(label.textContent));
            if (box.getAttribute("data-min") !== "0" || box.getAttribute("data-max") !== String(MOST) || box.title !== W.tip)
                throw new Error("header " + (n + 1) + "'s box reads " + JSON.stringify([box.getAttribute("data-min"), box.getAttribute("data-max"), box.title]));
            if (input.getAttribute("aria-label") !== name || input.value !== "0")
                throw new Error("header " + (n + 1) + "'s box is named " + JSON.stringify(input.getAttribute("aria-label")) + " and shows " + JSON.stringify(input.value));
            if (reset.title !== W.reset.replace("{0}", name)) throw new Error("header " + (n + 1) + "'s reset reads " + JSON.stringify(reset.title));
            if (!shown(label) || !shown(box) || !shown(reset)) throw new Error("header " + (n + 1) + "'s row does not show its parts");
        });
        out.notes.push("the card: its title, tooltip, chip and Reset All, and a row per header with its label, box and reset");

        // -- A header's count --
        B.step("header 1's count");
        var input = await enter(0, "30", "header 1's box");
        await leds(pi, 0, 30, "header 1 at 30");
        // The card keeps the rows of the same strips, so the box keeps the
        // focus.
        await B.sleep(1500);
        if (inputOf(0) !== input) throw new Error("the card drew header 1's row again");
        if (document.activeElement !== input) throw new Error("header 1's box lost the focus after its count went to the box");
        if (rowsOf(pi)[1].Leds !== 0) throw new Error("header 2 reads " + JSON.stringify(rowsOf(pi)[1].Leds) + " after header 1's count");
        await enter(0, "500", "header 1's box");
        await leds(pi, 0, MOST, "header 1 over its most");
        await B.leave(input);
        await realClick(one(rowEls()[0], 'button[data-ui="SettingResetButton"]', "header 1's reset"), "header 1's reset");
        await leds(pi, 0, 0, "header 1's reset");
        out.notes.push("header 1: 30 taken with Enter, the box kept the focus, 500 read " + MOST + ", the reset read 0");
        out.records.push({ line: 12346, check: "stand-in run, an LS100 stand-in on dummy_hcd: a row per header, Header 1 and Header 2, each with its label, a box from 0 to 138 named for the header with PadForge's tooltip, and its reset named for it. 30 typed into Header 1's box and taken with Enter wrote the row's Leds with the box keeping the focus, 500 read 138, and the reset read 0, each read back on a fresh connection" });

        // -- Reset All --
        B.step("Reset All");
        var in2 = await enter(1, "12", "header 2's box");
        await leds(pi, 1, 12, "header 2 at 12");
        await B.leave(in2);
        var in1 = await enter(0, "7", "header 1's box");
        await leds(pi, 0, 7, "header 1 at 7");
        await B.leave(in1);
        await realClick(one(card(), '.card-head button[data-ui="ResetAllButton"]', "the card's Reset All"), "Reset All");
        await leds(pi, 0, 0, "header 1 after Reset All");
        await leds(pi, 1, 0, "header 2 after Reset All");
        out.notes.push("Reset All: 7 and 12 read 0 on both headers");
        out.records.push({ line: 12339, check: "stand-in run, an LS100 stand-in on dummy_hcd: Reset All in PadForge's words with its tooltip, in the LED Strips card's head beside the title with its tooltip and the device chip. With 7 on Header 1 and 12 on Header 2 it set both to 0, read back on a fresh connection" });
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
