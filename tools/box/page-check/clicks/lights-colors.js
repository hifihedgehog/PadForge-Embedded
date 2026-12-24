// Clicks the Lighting card's colors and settings (pages/pad-lights.js,
// PadPage.xaml 10706-11910) on a box with a DualSense: the test one that
// tools/linux-probe/uhid-persona.c makes. The run makes an
// Xbox controller holding that device, as Add a Controller's tiles make one
// (MainWindow.xaml.cs 6264-6281 at bb59658c8), opens its Lights & Sound section and
// reads each write back on a fresh connection. The page is the focused
// window throughout (focusPage), so a click moves the focus and raises blur
// as a person's does, and the swatches are pressed with the real mouse
// (cdp.py's cdpMouse). What it checks:
// - The mode picker shows each mode's parts, and its reset sets Player
//   Number (10744-10787, DeviceSlotConfig.cs 1841-1843).
// - Each swatch sets the single color to its own and the hex box shows it.
//   A press clears the keyboard from a text box, as PadForge's window does
//   for a part that takes none (MainWindow_PreviewMouseDown_ClearFocus,
//   MainWindow.xaml.cs), and the swatch does not take it. Enter and Space
//   on a swatch do the same, and Space with Shift held does nothing
//   (ClickBorder.cs 82-87 and 96-105, LightbarSwatch_Click,
//   PadPage.xaml.cs 5568-5586).
// - The hex box applies its text on Enter and when the focus leaves it,
//   reads each pair as byte.TryParse with HexNumber does, writes nothing
//   for text it cannot read, shows the color as RRGGBB, and keeps what is
//   typed while it holds the focus and the color changes (5523-5559,
//   4845-4851).
// - Each RGB row's slider and box write its channel, and its reset puts
//   the channel's default back (DeviceSlotConfig.cs 1791-1801).
// - Color Cycle's switch and its reset, the palette's Reset Palette, Add
//   Color and remove buttons, pressed again and again while Color Cycle
//   runs (the palette step says why), and a palette color's Hex, R box and
//   G slider (2175-2220).
// - The audio rows, the bands' hex boxes, and the bands' resets, which give
//   each band its first color back (PadPage.SettingResets.cs 117-135).
// - Battery's colors and their resets' tooltips, "{0}: {1}".
// - Input Reactive: Fixed shows the pulse rows and the flash color, Cycle
//   the overlay's own palette, and Off hides them.
// - The card's Reset All (ResetLightbarAllCommand, 1736-1778).
// The controller is deleted at the end, whatever happened before. Run it
// with the settings copied first and put back after, and the
// test DualSense running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, cfgId = null;
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    var SINGLE = ["LightbarRed", "LightbarGreen", "LightbarBlue"];
    var DEFAULTS = "FF0000 00FF00 0000FF FFFF00";

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function C() { return M.byId(cfgId); }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function card() { var l = lights(); return l && l.querySelector(".lighting-card"); }
    function body() { var c = card(); return c && c.querySelector(".part-body-panel"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function hex2(v) { var s = Number(v).toString(16).toUpperCase(); return s.length < 2 ? "0" + s : s; }
    function hexOf(c) { return c.map(hex2).join(""); }
    function bytesOf(tag) { return [parseInt(tag.slice(0, 2), 16), parseInt(tag.slice(2, 4), 16), parseInt(tag.slice(4, 6), 16)]; }
    function same(o, props, want) { return !!o && props.every(function (p, i) { return o[p] === want[i]; }); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }

    // The members hold want on the page's model, then on a fresh
    // connection.
    async function holds(props, want, what) {
        try {
            await B.waitFor(function () { return same(C(), props, want); }, 6000, what);
        } catch (e) {
            var c = C();
            throw new Error(String(e && e.message || e) + ": the page's model reads " + props.map(function (p) { return c && c[p]; }).join(","));
        }
        var f = await B.fresh(), o = f.obj(cfgId);
        if (!same(o, props, want))
            throw new Error(what + ": a fresh connection reads " + props.map(function (p) { return o && o[p]; }).join(","));
    }
    // The members still hold want after a while, on both.
    async function keeps(props, want, ms, what) {
        await B.sleep(ms);
        var c = C();
        if (!same(c, props, want)) throw new Error(what + ": the page's model reads " + props.map(function (p) { return c[p]; }).join(","));
        var f = await B.fresh(), o = f.obj(cfgId);
        if (!same(o, props, want))
            throw new Error(what + ": a fresh connection reads " + props.map(function (p) { return o && o[p]; }).join(","));
    }
    // A palette's colors as RRGGBB, on the page's model or a fresh graph.
    function paletteText(prop, f) {
        return list(f ? f.get(cfgId, prop) : C()[prop]).map(function (e) {
            e = f ? deref(f, e) : e;
            return e && typeof e.R === "number" ? hexOf([e.R, e.G, e.B]) : "?";
        }).join(" ");
    }
    async function paletteIs(prop, want, what) {
        await B.waitFor(function () { return paletteText(prop) === want; }, 6000, what);
        var f = await B.fresh(), got = paletteText(prop, f);
        if (got !== want) throw new Error(what + ": a fresh connection reads " + got);
    }
    function typeIn(input, text, what) {
        B.reachable(input, what);
        input.focus();
        input.value = text;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function selectWith(value) {
        var all = card() ? card().querySelectorAll('select[data-ui="ComboBox"]') : [];
        for (var i = 0; i < all.length; i++)
            for (var j = 0; j < all[i].options.length; j++) if (all[i].options[j].value === value) return all[i];
        return null;
    }
    async function pickMode(value) {
        B.step("mode " + value);
        await B.comboPick(selectWith("Static"), function (o) { return o.value === value; }, "the mode picker");
        await holds(["LightbarMode"], [value], "LightbarMode " + value);
    }
    async function pickOverlay(value) {
        B.step("Input Reactive " + value);
        await B.comboPick(selectWith("Random"), function (o) { return o.value === value; }, "the Input Reactive picker");
        await holds(["InputReactiveMode"], [value], "InputReactiveMode " + value);
    }
    // A slider row of the mode card by its label.
    function sliderRow(label) {
        var b = body(), s = b && b.querySelector('input.ui-slider[aria-label="' + label + '"]');
        return s ? s.closest(".setting-row") : null;
    }
    async function shownRow(label) {
        return B.waitFor(function () { var r = sliderRow(label); return shown(r) && r; }, 5000, "the " + label + " row");
    }
    function resetOf(scope) { return one(scope, 'button[data-ui="ResetButton"]', "reset"); }
    function single() { return card().querySelector(".lighting-single"); }
    function hexBox() { return one(single(), "input.lightbar-hex", "hex box"); }
    function rgb(scope) {
        return {
            sliders: scope.querySelectorAll("input.dz-rgb-slider"),
            boxes: scope.querySelectorAll("input.dz-value-edit-tight"),
            resets: scope.querySelectorAll('button[data-ui="ResetButton"]')
        };
    }
    function palettes() { return card().querySelectorAll(".lighting-palette"); }
    function entryEls(pal) { return pal.querySelectorAll(".lighting-palette-entry"); }
    function shownBlocks() {
        return Array.prototype.filter.call(card().querySelectorAll(".lighting-block"), shown);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var rows = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        out.notes.push("connected rows by the test DualSense's names: " + rows.length);
        if (rows.length !== 1) throw new Error(rows.length + " connected rows carry the test DualSense's names, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasLightbar === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with a lightbar");
        cfgId = pad.DeviceConfig.$id;
        out.notes.push("made slot " + pi + ", whose device has a lightbar");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        await B.section(pi, "Lights & Sound");
        await B.ownOffer();
        await B.waitFor(function () { return shown(card()) && selectWith("Static"); }, 10000, "the Lighting card");

        // -- Static: the swatches, the hex box and the RGB rows --
        await pickMode("Static");
        await B.waitFor(function () { return shown(single()); }, 5000, "the single color in Static");
        if (palettes()[0] && shown(palettes()[0])) throw new Error("Color Cycle's palette shows in Static");
        // A first color no swatch has, so each swatch changes it.
        await B.typeThenLeave(rgb(single()).boxes[0], "200", "the R box");
        await holds(["LightbarRed"], [200], "R 200 from its box");
        var TAGS = ["0000FF", "FF0000", "00FF00", "FF00FF", "FFBF00", "00FFFF", "FFFFFF", "FF6B2C"];
        var LINES = [11137, 11153, 11169, 11185, 11201, 11217, 11233, 11249];
        var swatchChecks = [];
        for (var i = 0; i < TAGS.length; i++) {
            B.step("swatch " + (i + 1));
            var sw = single().querySelectorAll(".lightbar-swatch")[i];
            if (!sw || sw.title !== "#" + TAGS[i]) throw new Error("swatch " + (i + 1) + " is not #" + TAGS[i]);
            var red = rgb(single()).boxes[0];
            red.focus();
            await realClick(sw, "swatch " + (i + 1));
            await holds(SINGLE, bytesOf(TAGS[i]), "swatch " + (i + 1) + "'s color");
            if (hexBox().value !== TAGS[i]) throw new Error("the hex box shows " + hexBox().value + " after swatch " + (i + 1));
            if (document.activeElement !== document.body)
                throw new Error("the press on swatch " + (i + 1) + (document.activeElement === red ? " left the keyboard in the R box" : " gave the keyboard away"));
            swatchChecks.push("the swatch tipped #" + TAGS[i] + ", pressed with the real mouse while the R box held the focus, sets LightbarRed, "
                + "LightbarGreen and LightbarBlue to " + bytesOf(TAGS[i]).join(", ") + ", read on a fresh connection, the hex box shows "
                + TAGS[i] + ", and the R box has the keyboard no longer");
            // The positive control: the color stays long enough for the
            // box's lighting to send it to the DualSense.
            if (i === TAGS.length - 1) await B.sleep(1500);
        }
        B.step("Enter and Space on a swatch");
        await B.press(single().querySelectorAll(".lightbar-swatch")[1], "Enter", "swatch 2");
        await holds(SINGLE, [255, 0, 0], "swatch 2 by Enter");
        swatchChecks[1] += ". Enter on it, with the focus on it, does the same";
        var three = single().querySelectorAll(".lightbar-swatch")[2];
        three.focus();
        three.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", bubbles: true, cancelable: true }));
        await holds(SINGLE, [0, 255, 0], "swatch 3 by Space");
        swatchChecks[2] += ". Space on it, with the focus on it, does the same";
        var four = single().querySelectorAll(".lightbar-swatch")[3];
        four.focus();
        four.dispatchEvent(new KeyboardEvent("keydown", { key: " ", code: "Space", shiftKey: true, bubbles: true, cancelable: true }));
        await keeps(SINGLE, [0, 255, 0], 600, "Shift+Space on swatch 4");
        swatchChecks[3] += ". Space with Shift held writes nothing";
        LINES.forEach(function (line, k) { rec(line, swatchChecks[k]); });

        B.step("the hex box");
        var hx = hexBox();
        typeIn(hx, "#00ff7f", "the hex box");
        await B.press(hx, "Enter", "the hex box");
        await holds(SINGLE, [0, 255, 127], "#00ff7f and Enter in the hex box");
        if (hx.value !== "00FF7F") throw new Error("the hex box shows " + hx.value + " after #00ff7f and Enter");
        await B.sleep(1500);
        typeIn(hx, "zz", "the hex box");
        await B.leave(hx);
        await keeps(SINGLE, [0, 255, 127], 600, "zz left in the hex box");
        if (hx.value !== "00FF7F") throw new Error("the hex box shows " + hx.value + " after zz");
        typeIn(hx, "1 2 34", "the hex box");
        await B.leave(hx);
        await holds(SINGLE, [1, 2, 52], "1 2 34 left in the hex box");
        if (hx.value !== "010234") throw new Error("the hex box shows " + hx.value + " after 1 2 34");
        typeIn(hx, "ABCDEF", "the hex box");
        M.set(C(), "LightbarRed", 9);
        await holds(SINGLE, [9, 2, 52], "LightbarRed 9 while the hex box held the focus");
        if (hx.value !== "ABCDEF") throw new Error("the hex box dropped its typed text when LightbarRed changed while it held the focus");
        await B.leave(hx);
        await holds(SINGLE, [171, 205, 239], "ABCDEF applied as the focus left");
        if (hx.value !== "ABCDEF") throw new Error("the hex box shows " + hx.value + " after ABCDEF");
        rec(11285, "the hex box: #00ff7f and Enter set the color to 0, 255, 127 and it shows 00FF7F. zz left by the focus writes nothing and "
            + "it shows 00FF7F again. \"1 2 34\" left by the focus sets 1, 2, 52, each pair read as byte.TryParse with HexNumber reads it, "
            + "and it shows 010234. ABCDEF typed stays while LightbarRed changes and the box holds the focus, and leaving applies it as "
            + "171, 205, 239. Each read on a fresh connection");

        B.step("the RGB rows");
        await B.typeThenLeave(rgb(single()).boxes[0], "200", "the R box");
        await holds(SINGLE, [200, 205, 239], "R 200 from its box");
        if (hexBox().value !== "C8CDEF") throw new Error("the hex box shows " + hexBox().value + " after R 200");
        await B.slide(rgb(single()).sliders[1], 100, "the G slider");
        await holds(SINGLE, [200, 100, 239], "G 100 by its slider");
        await B.typeThenLeave(rgb(single()).boxes[2], "9", "the B box");
        await holds(SINGLE, [200, 100, 9], "B 9 from its box");
        if (hexBox().value !== "C86409") throw new Error("the hex box shows " + hexBox().value + " after B 9");
        var rs = rgb(single()).resets;
        var tips = [rs[0].title, rs[1].title, rs[2].title].join("|");
        if (tips !== "Reset Red|Reset Green|Reset Blue") throw new Error("the RGB resets are tipped " + tips);
        B.click(rgb(single()).resets[2], "Reset Blue");
        await holds(SINGLE, [200, 100, 255], "Reset Blue");
        B.click(rgb(single()).resets[0], "Reset Red");
        await holds(SINGLE, [0, 100, 255], "Reset Red");
        B.click(rgb(single()).resets[1], "Reset Green");
        await holds(SINGLE, [0, 0, 255], "Reset Green");
        if (hexBox().value !== "0000FF") throw new Error("the hex box shows " + hexBox().value + " after the resets");
        rec(11292, "R: 200 typed and left sets LightbarRed 200, the hex box follows to C8CDEF, and Reset Red, so tipped, sets 0. Each read on a fresh connection");
        rec(11298, "G: the slider moved to 100 sets LightbarGreen 100, and Reset Green, so tipped, sets 0. Each read on a fresh connection");
        rec(11304, "B: 9 typed and left sets LightbarBlue 9, the hex box follows to C86409, and Reset Blue, so tipped, sets 255. Each read on a fresh connection");

        // -- Breathing's period and Rainbow's brightness --
        await pickMode("Breathing");
        if (!shown(single())) throw new Error("the single color is hidden in Breathing");
        var prow = await shownRow("Period");
        await B.slide(prow.querySelector("input.ui-slider"), 1000, "the Period slider");
        await holds(["LightbarPeriodMs"], [1000], "Period 1000 by its slider");
        await B.typeThenLeave(sliderRow("Period").querySelector("input.field-value-edit"), "4500", "the Period box");
        await holds(["LightbarPeriodMs"], [4500], "Period 4500 from its box");
        B.click(resetOf(sliderRow("Period")), "the Period's reset");
        await holds(["LightbarPeriodMs"], [3000], "the Period's reset");
        rec(10799, "Period, shown in Breathing: the slider moved to 1000 sets LightbarPeriodMs 1000, 4500 typed and left sets 4500, and its reset sets 3000. Each read on a fresh connection");
        await pickMode("Rainbow");
        if (shown(single())) throw new Error("the single color shows in Rainbow");
        var brow = await shownRow("Brightness");
        await B.typeThenLeave(brow.querySelector("input.field-value-edit"), "50", "the Brightness box");
        await holds(["LightbarRainbowBrightness"], [50], "Brightness 50 from its box");
        B.click(resetOf(sliderRow("Brightness")), "the Brightness's reset");
        await holds(["LightbarRainbowBrightness"], [100], "the Brightness's reset");
        rec(10813, "Brightness, shown in Rainbow alone: 50 typed and left sets LightbarRainbowBrightness 50, and its reset sets 100. Each read on a fresh connection");

        // -- Color Cycle: the switch and the palette --
        await pickMode("ColorCycle");
        await B.waitFor(function () { return C().ShowPaletteForBase === true && shown(palettes()[0]); }, 5000, "Color Cycle's palette");
        if (shown(sliderRow("Brightness"))) throw new Error("Rainbow's Brightness shows in Color Cycle");
        var smooth = one(card(), 'input[type="checkbox"][aria-label="Blend Smoothly Between Palette Colors"]', "Blend Smoothly switch");
        var smoothRow = smooth.closest(".setting-row");
        if (C().LightbarColorCycleSmooth !== false) {
            B.click(smooth.closest("label"), "Blend Smoothly");
            await holds(["LightbarColorCycleSmooth"], [false], "Blend Smoothly off");
        }
        B.click(smooth.closest("label"), "Blend Smoothly");
        await holds(["LightbarColorCycleSmooth"], [true], "Blend Smoothly on");
        B.click(smooth.closest("label"), "Blend Smoothly");
        await holds(["LightbarColorCycleSmooth"], [false], "Blend Smoothly off again");
        B.click(one(smoothRow, 'button[data-ui="SettingResetButton"]', "Blend Smoothly's reset"), "Blend Smoothly's reset");
        await holds(["LightbarColorCycleSmooth"], [true], "Blend Smoothly's reset");
        if (!smooth.checked) throw new Error("the switch shows off after its reset");
        rec(10955, "Blend Smoothly Between Palette Colors, shown in Color Cycle: the switch turns LightbarColorCycleSmooth on and off, "
            + "and its reset turns it on and the switch shows it. Each read on a fresh connection");

        // Reset Palette, from the four colors a new slot holds, then 30
        // rounds of Add Color and Reset Palette, the added color's remove
        // button, then the first color's until one color is left, whose
        // remove takes nothing away (DeviceSlotConfig.cs 1372 at 04fa34486),
        // and Reset Palette again.
        // Each press changes the list under the palette's lock while Color
        // Cycle's tick reads it. Before PadForge's fix 04fa34486 the change
        // announced itself inside the lock, and the pass it started waited
        // for the device lock that a tick held while it waited for the
        // palette lock (1311-1342 and 2023-2034, UserEffectsDispatcher.cs
        // 1426, 3688-4649 and 4507, Ds5EffectSynthesizer.cs 928). 3 of 16
        // Reset presses froze the box that way in a test. Since the fix a
        // change is announced after the lock is released, and the tick reads
        // a copy the change published, with no lock (DeviceSlotConfig.cs
        // 1303, 1319 and 1340 at 04fa34486). Each of the three freezes came
        // at one of a run's first two Reset presses. A color's own parts
        // change the color, not the list (107-110).
        B.step("Color Cycle's palette");
        function cc(sel, what) { B.click(one(palettes()[0], sel, what), what); }
        function drawn(n, what) { return B.waitFor(function () { var e = entryEls(palettes()[0]); return e.length === n && e; }, 5000, what); }
        var pressStart = Date.now();
        cc(".lighting-palette-reset", "Color Cycle's Reset Palette");
        await paletteIs("LightbarPalette", DEFAULTS, "Color Cycle's Reset Palette at the start");
        var ROUNDS = 30, roundsStart = Date.now();
        for (var round = 1; round <= ROUNDS; round++) {
            cc(".lighting-palette-add", "Color Cycle's Add Color");
            await paletteIs("LightbarPalette", DEFAULTS + " FF0000", "Color Cycle's Add Color, round " + round);
            cc(".lighting-palette-reset", "Color Cycle's Reset Palette");
            await paletteIs("LightbarPalette", DEFAULTS, "Color Cycle's Reset Palette, round " + round);
        }
        var roundsEnd = Date.now();
        await drawn(4, "four colors drawn after the resets");
        cc(".lighting-palette-add", "Color Cycle's Add Color");
        await paletteIs("LightbarPalette", DEFAULTS + " FF0000", "Color Cycle's Add Color before a remove");
        var added = (await drawn(5, "Color Cycle's added color"))[4];
        B.click(one(added, ".lighting-palette-remove", "the added color's remove button"), "the added color's remove button");
        await paletteIs("LightbarPalette", DEFAULTS, "the added color's remove button");
        // Down to one color, whose remove button then takes nothing away
        // (1372 at 04fa34486).
        var left = DEFAULTS.split(" ");
        while (left.length > 1) {
            var first = (await drawn(left.length, left.length + " colors drawn"))[0];
            B.click(one(first, ".lighting-palette-remove", "the first color's remove button"), "the first color's remove button");
            left = left.slice(1);
            await paletteIs("LightbarPalette", left.join(" "), "the first color's remove button, " + left.length + " left");
        }
        var last = (await drawn(1, "one color drawn"))[0];
        B.click(one(last, ".lighting-palette-remove", "the last color's remove button"), "the last color's remove button");
        await B.sleep(800);
        await paletteIs("LightbarPalette", left.join(" "), "the last color's remove button");
        cc(".lighting-palette-reset", "Color Cycle's Reset Palette");
        await paletteIs("LightbarPalette", DEFAULTS, "Color Cycle's Reset Palette from one color");
        await drawn(4, "four colors drawn after the last reset");
        var pressEnd = Date.now();
        out.notes.push("by the page's clock, in ms after the epoch: the palette presses " + pressStart + " to " + pressEnd
            + ", the Add and Reset rounds " + roundsStart + " to " + roundsEnd);
        rec(11047, "Color Cycle's Reset Palette, pressed " + (ROUNDS + 2) + " times while Color Cycle ran for the test DualSense, puts back red, green, blue and yellow, "
            + ROUNDS + " times from five colors and once from one. The box answered each read on a fresh connection");
        rec(11040, "Color Cycle's Add Color adds FF0000 after FFFF00, " + (ROUNDS + 1) + " times while Color Cycle ran. Each read on a fresh connection");
        rec(10987, "a Color Cycle color's remove button takes that color away, the added one and then the first three, and on the one color left it takes "
            + "nothing away (DeviceSlotConfig.cs 1372 at 04fa34486). Each read on a fresh connection");
        var colors = DEFAULTS.split(" ");
        var at = colors.length - 1;
        var withLast = function (tag) { return colors.slice(0, at).concat([tag]).join(" "); };
        await B.typeThenLeave(one(entryEls(palettes()[0])[at], "input.lighting-entry-hex", "the last color's Hex"), "3366CC", "the last color's Hex");
        await paletteIs("LightbarPalette", withLast("3366CC"), "3366CC in the last color's Hex");
        await B.typeThenLeave(rgb(entryEls(palettes()[0])[at]).boxes[0], "17", "the last color's R box");
        await paletteIs("LightbarPalette", withLast("1166CC"), "R 17 in the last color");
        await B.slide(rgb(entryEls(palettes()[0])[at]).sliders[1], 200, "the last color's G slider");
        await paletteIs("LightbarPalette", withLast("11C8CC"), "G 200 on the last color's slider");
        if (one(entryEls(palettes()[0])[at], "input.lighting-entry-hex", "Hex").value !== "11C8CC")
            throw new Error("the last color's Hex does not follow its channels");
        rec(11014, "a palette color's Hex: 3366CC typed and left sets the color to 51, 102, 204, and the box follows its channels to 11C8CC. Read on a fresh connection");
        rec(11022, "a palette color's R box: 17 typed and left sets the color's R to 17. Read on a fresh connection");
        rec(11026, "a palette color's G slider: moved to 200 sets the color's G to 200. Read on a fresh connection");
        var basePalette = withLast("11C8CC");

        // -- Crossfade at Boundaries: the audio rows and the bands --
        await pickMode("AudioCrossFade");
        if (shown(palettes()[0])) throw new Error("Color Cycle's palette shows in Crossfade at Boundaries");
        var srow = await shownRow("Sensitivity");
        await B.typeThenLeave(srow.querySelector("input.field-value-edit"), "7.5", "the Sensitivity box");
        await holds(["AudioLightbarSensitivity"], [7.5], "Sensitivity 7.5");
        B.click(resetOf(sliderRow("Sensitivity")), "the Sensitivity's reset");
        await holds(["AudioLightbarSensitivity"], [4], "the Sensitivity's reset");
        await B.slide((await shownRow("Low-to-Mid Boundary")).querySelector("input.ui-slider"), 40, "the Low-to-Mid slider");
        await holds(["AudioLowToMidPercent"], [40], "Low-to-Mid 40");
        B.click(resetOf(sliderRow("Low-to-Mid Boundary")), "the Low-to-Mid reset");
        await holds(["AudioLowToMidPercent"], [33], "the Low-to-Mid reset");
        await B.typeThenLeave((await shownRow("Mid-to-High Boundary")).querySelector("input.field-value-edit"), "70", "the Mid-to-High box");
        await holds(["AudioMidToHighPercent"], [70], "Mid-to-High 70");
        B.click(resetOf(sliderRow("Mid-to-High Boundary")), "the Mid-to-High reset");
        await holds(["AudioMidToHighPercent"], [66], "the Mid-to-High reset");
        await B.typeThenLeave((await shownRow("Crossfade Width")).querySelector("input.field-value-edit"), "12.5", "the Crossfade box");
        await holds(["AudioCrossFadePercent"], [12.5], "Crossfade 12.5");
        B.click(resetOf(sliderRow("Crossfade Width")), "the Crossfade reset");
        await holds(["AudioCrossFadePercent"], [5], "the Crossfade reset");
        rec(11059, "Sensitivity, shown in the audio modes: 7.5 typed and left sets AudioLightbarSensitivity 7.5, and its reset sets 4. Each read on a fresh connection");
        rec(11073, "Low-to-Mid Boundary: the slider moved to 40 sets AudioLowToMidPercent 40, and its reset sets 33. Each read on a fresh connection");
        rec(11083, "Mid-to-High Boundary: 70 typed and left sets AudioMidToHighPercent 70, and its reset sets 66. Each read on a fresh connection");
        rec(11096, "Crossfade Width, shown in Crossfade at Boundaries: 12.5 typed and left sets AudioCrossFadePercent 12.5, and its reset sets 5. Each read on a fresh connection");

        B.step("the bands' hex boxes");
        var LOW = ["AudioLowR", "AudioLowG", "AudioLowB"], MID = ["AudioMidR", "AudioMidG", "AudioMidB"], HIGH = ["AudioHighR", "AudioHighG", "AudioHighB"];
        function bands() { return card().querySelectorAll("input.band-hex"); }
        await B.waitFor(function () { return bands().length === 3 && shown(bands()[0]); }, 5000, "the bands' hex boxes");
        typeIn(bands()[0], "102030", "the Low band's hex box");
        await B.press(bands()[0], "Enter", "the Low band's hex box");
        await holds(LOW, [16, 32, 48], "102030 and Enter in the Low band's box");
        typeIn(bands()[1], "a0b0c0", "the Mid band's hex box");
        await B.leave(bands()[1]);
        await holds(MID, [160, 176, 192], "a0b0c0 left in the Mid band's box");
        typeIn(bands()[2], "  #FFEEDD  ", "the High band's hex box");
        await B.press(bands()[2], "Enter", "the High band's hex box");
        await holds(HIGH, [255, 238, 221], "#FFEEDD and Enter in the High band's box");
        var bandText = [bands()[0].value, bands()[1].value, bands()[2].value].join(" ");
        if (bandText !== "102030 A0B0C0 FFEEDD") throw new Error("the bands' boxes show " + bandText);
        rec(11519, "the Low band's hex box: 102030 and Enter set AudioLowR, G and B to 16, 32, 48, and it shows 102030. Read on a fresh connection");
        rec(11578, "the Mid band's hex box: a0b0c0 left by the focus sets the Mid color to 160, 176, 192, and it shows A0B0C0. Read on a fresh connection");
        rec(11637, "the High band's hex box: \"  #FFEEDD  \" and Enter set the High color to 255, 238, 221, the text trimmed and the # dropped, and it shows FFEEDD. Read on a fresh connection");

        B.step("the bands' resets");
        var labels = Array.prototype.map.call(bands(), function (b) {
            return one(b.closest(".band-hex-dock"), 'button[data-ui="SettingResetButton"]', "band reset").getAttribute("data-setting-label");
        }).join("|");
        if (labels !== "Low Color|Mid Color|High Color") throw new Error("the bands' resets are named " + labels);
        // A press of a band's reset, and what the band and its box then hold.
        // The other bands keep their colors.
        async function resetBand(i, name, first, text, all) {
            await realClick(one(bands()[i].closest(".band-hex-dock"), 'button[data-ui="SettingResetButton"]', "the " + name + " band's reset"), "the " + name + " band's reset");
            await holds([LOW, MID, HIGH][i], first, "the " + name + " band's reset");
            await keeps(LOW.concat(MID, HIGH), all, 400, "the " + name + " band's reset");
            if (bands()[i].value !== text) throw new Error("the " + name + " band's box shows " + bands()[i].value + " after its reset");
        }
        typeIn(bands()[0], "zzzzzz", "the Low band's hex box");
        await resetBand(0, "Low", [0, 255, 0], "00FF00", [0, 255, 0, 160, 176, 192, 255, 238, 221]);
        await resetBand(1, "Mid", [255, 255, 0], "FFFF00", [0, 255, 0, 255, 255, 0, 255, 238, 221]);
        await resetBand(2, "High", [255, 0, 0], "FF0000", [0, 255, 0, 255, 255, 0, 255, 0, 0]);
        rec(11518, "the Low band's reset, named Low Color, pressed with the real mouse while zzzzzz stood in the band's box, sets the Low color to 0, 255, 0 "
            + "and leaves the other two (PadPage.SettingResets.cs 117-135), and the box shows 00FF00. Read on a fresh connection");
        rec(11577, "the Mid band's reset, named Mid Color, sets the Mid color alone to 255, 255, 0, and the box shows FFFF00. Read on a fresh connection");
        rec(11636, "the High band's reset, named High Color, sets the High color alone to 255, 0, 0, and the box shows FF0000. Read on a fresh connection");

        B.step("a band's RGB row");
        var lowBlock = bands()[0].closest(".lighting-block");
        await B.typeThenLeave(rgb(lowBlock).boxes[0], "99", "the Low band's R box");
        await holds(LOW, [99, 255, 0], "the Low band's R 99");
        if (bands()[0].value !== "63FF00") throw new Error("the Low band's box shows " + bands()[0].value + " after R 99");
        B.click(rgb(bands()[0].closest(".lighting-block")).resets[0], "the Low band's Reset Red");
        await holds(LOW, [0, 255, 0], "the Low band's Reset Red");
        if (bands()[0].value !== "00FF00") throw new Error("the Low band's box shows " + bands()[0].value + " after its Reset Red");
        rec(11526, "the Low band's R: 99 typed and left sets AudioLowR 99 and the band's hex box follows to 63FF00, and its reset sets 0. Each read on a fresh connection");

        // -- Battery --
        await pickMode("Battery");
        var blocks = await B.waitFor(function () { var b = shownBlocks(); return b.length === 2 && b; }, 5000, "Battery's two colors");
        var titles = blocks.map(function (b) { return one(b, ".lighting-block-title", "title").textContent; }).join("|");
        if (titles !== "Low Battery|Full Battery") throw new Error("Battery's colors are titled " + titles);
        var btips = blocks.map(function (b) {
            return Array.prototype.map.call(rgb(b).resets, function (r) { return r.title; }).join("|");
        }).join("|");
        if (btips !== "Low Battery: Reset Red|Low Battery: Reset Green|Low Battery: Reset Blue|Full Battery: Reset Red|Full Battery: Reset Green|Full Battery: Reset Blue")
            throw new Error("Battery's resets are tipped " + btips);
        await B.typeThenLeave(rgb(blocks[0]).boxes[0], "128", "Low Battery's R box");
        await holds(["LightbarBatteryLowR"], [128], "Low Battery's R 128");
        B.click(rgb(shownBlocks()[0]).resets[0], "Low Battery's Reset Red");
        await holds(["LightbarBatteryLowR"], [255], "Low Battery's Reset Red");
        await B.slide(rgb(shownBlocks()[1]).sliders[2], 77, "Full Battery's B slider");
        await holds(["LightbarBatteryHighB"], [77], "Full Battery's B 77");
        B.click(rgb(shownBlocks()[1]).resets[2], "Full Battery's Reset Blue");
        await holds(["LightbarBatteryHighB"], [0], "Full Battery's Reset Blue");
        rec(11356, "Low Battery's R, shown in Battery: 128 typed and left sets LightbarBatteryLowR 128, and its reset, tipped \"Low Battery: Reset Red\", sets 255. Each read on a fresh connection");
        rec(11459, "Full Battery's B: the slider moved to 77 sets LightbarBatteryHighB 77, and its reset, tipped \"Full Battery: Reset Blue\", sets 0. Each read on a fresh connection");

        // -- Input Reactive --
        await pickOverlay("Fixed");
        await B.waitFor(function () { return C().IsInputReactiveActive === true && C().IsInputReactiveFixed === true; }, 5000, "the overlay on and Fixed");
        var hrow = await shownRow("Pulse Hold");
        await B.typeThenLeave(hrow.querySelector("input.field-value-edit"), "250", "the Pulse Hold box");
        await holds(["LightbarInputHoldMs"], [250], "Pulse Hold 250");
        B.click(resetOf(sliderRow("Pulse Hold")), "the Pulse Hold reset");
        await holds(["LightbarInputHoldMs"], [0], "the Pulse Hold reset");
        await B.slide((await shownRow("Pulse Decay")).querySelector("input.ui-slider"), 1000, "the Pulse Decay slider");
        await holds(["LightbarInputDecayMs"], [1000], "Pulse Decay 1000");
        B.click(resetOf(sliderRow("Pulse Decay")), "the Pulse Decay reset");
        await holds(["LightbarInputDecayMs"], [600], "the Pulse Decay reset");
        var flash = await B.waitFor(function () { var f = card().querySelector(".lighting-flash"); return shown(f) && f; }, 5000, "the flash color");
        var ftips = Array.prototype.map.call(rgb(flash).resets, function (r) { return r.title; }).join("|");
        if (ftips !== "Per-Press Flash Color: Reset Red|Per-Press Flash Color: Reset Green|Per-Press Flash Color: Reset Blue")
            throw new Error("the flash color's resets are tipped " + ftips);
        await B.typeThenLeave(rgb(flash).boxes[0], "10", "the flash color's R box");
        await holds(["InputReactiveR"], [10], "the flash color's R 10");
        B.click(rgb(card().querySelector(".lighting-flash")).resets[0], "the flash color's Reset Red");
        await holds(["InputReactiveR"], [255], "the flash color's Reset Red");
        rec(11702, "Pulse Hold, shown while the overlay is on: 250 typed and left sets LightbarInputHoldMs 250, and its reset sets 0. Each read on a fresh connection");
        rec(11712, "Pulse Decay: the slider moved to 1000 sets LightbarInputDecayMs 1000, and its reset sets 600. Each read on a fresh connection");
        rec(11834, "the flash color's R, shown in Fixed: 10 typed and left sets InputReactiveR 10, and its reset, tipped \"Per-Press Flash Color: Reset Red\", sets 255. Each read on a fresh connection");

        await pickOverlay("Cycle");
        await B.waitFor(function () { return C().ShowPaletteForOverlay === true && shown(palettes()[1]); }, 5000, "the overlay's palette");
        if (shown(card().querySelector(".lighting-flash"))) throw new Error("the flash color shows in Cycle");
        B.click(one(palettes()[1], ".lighting-palette-reset", "the overlay's Reset Palette"), "the overlay's Reset Palette");
        await paletteIs("LightbarInputReactivePalette", DEFAULTS, "the overlay's Reset Palette at the start");
        B.click(one(palettes()[1], ".lighting-palette-add", "the overlay's Add Color"), "the overlay's Add Color");
        await paletteIs("LightbarInputReactivePalette", DEFAULTS + " FF0000", "the overlay's Add Color");
        var oadded = await B.waitFor(function () { var e = entryEls(palettes()[1]); return e.length === 5 && e[4]; }, 5000, "the overlay's added color");
        await B.typeThenLeave(one(oadded, "input.lighting-entry-hex", "the overlay's added Hex"), "5A5A5A", "the overlay's added Hex");
        await paletteIs("LightbarInputReactivePalette", DEFAULTS + " 5A5A5A", "5A5A5A in the overlay's added color");
        if (paletteText("LightbarPalette") !== basePalette) throw new Error("the overlay's palette edit reached Color Cycle's");
        B.click(one(palettes()[1], ".lighting-palette-reset", "the overlay's Reset Palette"), "the overlay's Reset Palette");
        await paletteIs("LightbarInputReactivePalette", DEFAULTS, "the overlay's Reset Palette");
        await B.waitFor(function () { return entryEls(palettes()[1]).length === 4; }, 5000, "four overlay colors drawn");
        B.click(one(palettes()[1], ".lighting-palette-add", "the overlay's Add Color"), "the overlay's Add Color");
        await paletteIs("LightbarInputReactivePalette", DEFAULTS + " FF0000", "the overlay's Add Color again");
        var oagain = await B.waitFor(function () { var e = entryEls(palettes()[1]); return e.length === 5 && e[4]; }, 5000, "the overlay's second added color");
        B.click(one(oagain, ".lighting-palette-remove", "the overlay's remove button"), "the overlay's remove button");
        await paletteIs("LightbarInputReactivePalette", DEFAULTS, "the overlay's Remove");
        rec(11799, "the overlay's Add Color, shown in Cycle, adds FF0000 after FFFF00 to LightbarInputReactivePalette. Read on a fresh connection");
        rec(11773, "an overlay color's Hex: 5A5A5A typed and left sets the entry to 90, 90, 90, and Color Cycle's palette stays as it was. Read on a fresh connection");
        rec(11806, "the overlay's Reset Palette puts back red, green, blue and yellow, from five colors. Read on a fresh connection");
        rec(11746, "an overlay color's remove button takes that color away and leaves the four others. Read on a fresh connection");

        await pickOverlay("Off");
        await B.waitFor(function () { return C().IsInputReactiveActive === false && !shown(sliderRow("Pulse Hold")) && !shown(palettes()[1]); }, 5000, "the overlay's parts hidden");
        await pickOverlay("Random");
        await B.waitFor(function () { return shown(sliderRow("Pulse Hold")); }, 5000, "the pulse rows in Random");
        B.click(resetOf(selectWith("Random").closest(".setting-row")), "the Input Reactive reset");
        await holds(["InputReactiveMode"], ["Off"], "the Input Reactive reset");
        rec(11681, "Input Reactive: Fixed shows the pulse rows and the flash color, Cycle the overlay's own palette and hides the flash color, "
            + "Off hides them all, and its reset sets Off from Random. Each value read on a fresh connection");

        // -- The games line and the mode's reset --
        await pickMode("PlayerNumber");
        await B.waitFor(function () { return shown(card().querySelector(".lightbar-games-line")); }, 5000, "the games line in Player Number");
        await pickMode("Static");
        if (shown(card().querySelector(".lightbar-games-line"))) throw new Error("the games line shows in Static");
        B.click(resetOf(selectWith("Static").closest(".setting-row")), "the mode's reset");
        await holds(["LightbarMode"], ["PlayerNumber"], "the mode's reset");
        rec(10744, "Mode: Static, Breathing, Rainbow, Color Cycle, Crossfade at Boundaries, Battery and Player Number each set LightbarMode "
            + "and show that mode's parts, the games line showing in Player Number with the overlay off, and its reset sets Player Number. "
            + "Each value read on a fresh connection");

        // -- The card's Reset All --
        B.step("Reset All");
        await pickMode("Static");
        typeIn(hexBox(), "010203", "the hex box");
        await B.press(hexBox(), "Enter", "the hex box");
        await holds(SINGLE, [1, 2, 3], "010203 in the hex box");
        await pickOverlay("Fixed");
        // By the real mouse, with the focus still in the hex box: a press
        // takes the focus before the click, as WPF's button does
        // (ButtonBase.cs 413-422), so the box's text goes in first and Reset
        // All after it. A bare click() moves no focus, and a run that pressed
        // it that way ended with the rest reset and the color still 1, 2, 3.
        await realClick(one(card(), 'button[data-ui="ResetAllButton"]', "the card's Reset All"), "the card's Reset All");
        await holds(["LightbarMode", "InputReactiveMode", "LightbarRed", "LightbarGreen", "LightbarBlue", "LightbarPeriodMs", "AudioLowR", "AudioLowG", "AudioLowB"],
            ["PlayerNumber", "Off", 0, 0, 255, 3000, 0, 255, 0], "the card's Reset All");
        rec(10736, "the card's Reset All, from Static with 1, 2, 3 and Fixed, sets Player Number, Off, the color 0, 0, 255, the period 3000 "
            + "and the Low band 0, 255, 0. Read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var k = 0; k < left.length; k++) {
                var i2 = left[k];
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
