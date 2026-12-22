// Checks the Key Colors card's layer chips (pages/pad-lights.js, layerChips,
// PadPage.xaml 12417-12451) and Other Lights on a shift layer (12455-12464),
// with the Ducky One 2 RGB stand-in, 04D9:0348, served on dummy_udc.0, as
// clicks/key-colors.js runs it. The run makes an Xbox controller with the
// keyboard row and, on Lights & Sound:
// - No chip shows while the slot has only its Base layer (HasLayers,
//   KeyColorsCardViewModel.cs 133).
// - A shift layer added through the box's Shift Layer window
//   (AddShiftLayer_Click) brings the chips (PadViewModel.cs 2970): Base,
//   checked, with no dot, then the new layer with a dot in its color
//   (HexToBrushConverter, #AARRGGBB).
// - A press on the new layer's chip checks it, unchecks Base and sets the
//   card's SelectedLayerMask to the layer (KeyColorLayer_Click,
//   PadPage.xaml.cs 5489-5493). Other Lights then offers the Base layer's
//   colors first (KeyColorsCardViewModel.cs 161-194).
// - A color given to every key on the shift layer shows in the picture on
//   that layer and not on Base, and a press on Base's chip takes the card
//   back to Base with its three choices.
// Every write is read back on a fresh connection. Run it on a board with
// its settings copied first and put back after. The run deletes the
// controller at the end, whatever happened before, which takes its layer
// with it, and leaves every controller it found alone. The notes name no
// device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false;
    var LAYER = "page-check colors";
    // PadForge's words (Strings.resx at bb59658c8).
    var W = {
        base: "Base", // 4040
        baseFormat: "{0} Layer Colors", // 2198
        mode: "Same as Lightbar", // 2199
        off: "Off", // 2200
        color: "One Color", // 2201
        allKeys: "All Keys", // 2205
        apply: "Apply Color", // 2223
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
    function chips() { var c = card(); return c ? Array.prototype.slice.call(c.querySelectorAll(".key-colors-layers > label.key-colors-layer")) : []; }
    function chipText(ch) { return ch.querySelector(".ui-radio-text").textContent; }
    function chipRadio(ch) { return ch.querySelector("input"); }
    function lights() { var c = card(); return c ? Array.prototype.slice.call(c.querySelectorAll(".key-lights .key-light")) : []; }
    function colored(css) { return lights().filter(function (e) { return e.classList.contains("own") && e.style.backgroundColor === css; }).length; }
    function owned() { return lights().filter(function (e) { return e.classList.contains("own"); }).length; }
    function choices() {
        var s = card() && card().querySelector(".key-colors-others select");
        return s ? Array.prototype.map.call(s.options, function (o) { return o.textContent; }) : null;
    }
    // A layer's color as HexToBrushConverter reads it: #AARRGGBB, #RRGGBB,
    // or its gray fallback for none.
    function layerCss(hex) {
        var m = /^#([0-9a-f]{6}|[0-9a-f]{8})$/i.exec(typeof hex === "string" ? hex : "");
        if (!m) return null;
        var x = m[1], a = x.length === 8 ? parseInt(x.slice(0, 2), 16) / 255 : 1, rgb = x.slice(-6);
        var r = parseInt(rgb.slice(0, 2), 16), g = parseInt(rgb.slice(2, 4), 16), b = parseInt(rgb.slice(4, 6), 16);
        return a === 1 ? "rgb(" + r + ", " + g + ", " + b + ")" : "rgba(" + r + ", " + g + ", " + b + ", " + Math.round(a * 1000) / 1000 + ")";
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function holds(kc, test, what, ms) {
        try {
            await B.waitFor(function () { return test(kc); }, ms || 6000, what);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": the page's model reads " + JSON.stringify({
                SelectedLayerMask: kc.SelectedLayerMask, HasLayers: kc.HasLayers, IsBaseLayer: kc.IsBaseLayer,
                BackgroundRule: kc.BackgroundRule, Layers: list(kc.Layers).length
            }));
        }
        var f = await B.fresh(), o = f.obj(kc.$id);
        if (!o || !test(o)) throw new Error(what + ": a fresh connection reads otherwise");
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
            return p && p.SelectedDeviceCaps && typeof p.SelectedDeviceCaps === "object" && p.KeyColors && typeof p.KeyColors === "object" && p;
        }, 15000, "the controller's device facts and its Key Colors card");
        await B.waitFor(function () { return pad.SelectedDeviceCaps.keyColorsCard === true; }, 20000, "keyColorsCard on the keyboard row");
        var kc = pad.KeyColors;
        await B.waitFor(function () { return kc.HasKeys === true; }, 10000, "the card attached to the keyboard's lights");
        var tabs0 = list(pad.LayerTabs).length;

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
        // As clicks/key-colors.js: the click waits for the box's tab to rest.
        var restFrom = Date.now(), lastTab = pad.SelectedConfigTab;
        await B.waitFor(function () {
            if (pad.SelectedConfigTab !== lastTab) { lastTab = pad.SelectedConfigTab; restFrom = Date.now(); }
            return window.padforge.pad.sentTab(pad) === -1 && Date.now() - restFrom >= 1000;
        }, 10000, "the controller's tab at rest");
        B.click(strip, W.section);
        await B.waitFor(function () { return strip.getAttribute("aria-checked") === "true"; }, 5000, "the Lights & Sound button pressed");
        var cd = await B.waitFor(function () { var c = card(); return shown(c) && c; }, 10000, "the Key Colors card");
        var panel = one(cd, ".key-colors-layers", "the layers' panel");
        if (kc.HasLayers !== false || shown(panel) || chips().length !== 1)
            throw new Error("with the Base layer alone the panel shows " + shown(panel) + " with " + chips().length + " chips, HasLayers " + JSON.stringify(kc.HasLayers));
        await B.waitFor(function () { return lights().length > 0; }, 10000, "the picture's lights");

        B.step("a shift layer");
        M.invoke(M.byId(pad.$id), "AddShiftLayer_Click");
        var w = await B.waitFor(function () {
            var x = M.byId(pad.$id).ShiftDialog;
            return x && typeof x === "object" && M.byId(x.$id);
        }, 8000, "the Shift Layer window");
        M.set(w, "LayerNameBoxText", LAYER);
        await B.waitFor(function () { return M.byId(w.$id).LayerNameBoxText === LAYER; }, 5000, "the window's name");
        var pick = null;
        list(M.byId(w.$id).InputComboGroups).some(function (g) {
            var items = list((g && g.$id !== undefined && M.byId(g.$id) || g || {}).Items);
            if (items.length) { pick = items[0]; return true; }
            return false;
        });
        if (!pick) throw new Error("the input picker lists no input");
        M.set(M.byId(w.$id), "InputComboSelectedItem", pick);
        await B.waitFor(function () { return M.byId(w.$id).InputPlaceholderVisible === false; }, 5000, "the picked input");
        M.invoke(M.byId(w.$id), "SaveButton_Click");
        await B.waitFor(function () { return !M.byId(pad.$id).ShiftDialog; }, 8000, "Save to close the window");
        await B.waitFor(function () { return list(M.byId(pad.$id).LayerTabs).length === tabs0 + 1; }, 8000, "the new layer tab");
        var layer = await B.waitFor(function () {
            var l = list(kc.Layers);
            return kc.HasLayers === true && l.length === 2 && l[1] && l[1].LayerName === LAYER && l[1];
        }, 8000, "the card's two layers");
        var mask = layer.LayerMask, base = list(kc.Layers)[0];
        if (base.IsBase !== true || kc.SelectedLayerMask !== base.LayerMask) throw new Error("the card does not stay on Base after the layer was added");
        if (strip.getAttribute("aria-checked") !== "true") {
            B.click(strip, W.section);
            await B.waitFor(function () { return strip.getAttribute("aria-checked") === "true"; }, 5000, "Lights & Sound again");
        }
        await B.waitFor(function () { return shown(panel) && chips().length === 2; }, 5000, "the two chips");
        var c0 = chips()[0], c1 = chips()[1];
        var baseName = base.LayerName;
        if (chipText(c0) !== baseName || chipText(c1) !== LAYER)
            throw new Error("the chips read " + JSON.stringify([chipText(c0) === baseName, chipText(c1) === LAYER]));
        if (!chipRadio(c0).checked || chipRadio(c1).checked) throw new Error("Base's chip is not the checked one");
        if (c0.querySelector(".key-colors-layer-dot")) throw new Error("Base's chip has a dot");
        var dot = c1.querySelector(".key-colors-layer-dot");
        var want = layerCss(layer.Color);
        if (!dot) throw new Error("the layer's chip has no dot");
        var got = getComputedStyle(dot).backgroundColor;
        if (want !== null && got !== want) throw new Error("the layer's dot is " + got + ", its color " + want);
        if (JSON.stringify(choices()) !== JSON.stringify([W.mode, W.off, W.color])) throw new Error("Other Lights on Base offers " + JSON.stringify(choices()));
        out.notes.push("the layer added: two chips, Base checked with no dot, the layer with a dot, its color " + (want === null ? "none" : "set"));

        B.step("the layer's chip");
        await realClick(c1, "the layer's chip");
        await holds(kc, function (o) { return o.SelectedLayerMask === mask && o.IsBaseLayer === false; }, "the card on the layer");
        await B.waitFor(function () { return chipRadio(chips()[1]).checked && !chipRadio(chips()[0]).checked; }, 3000, "the layer's chip checked");
        var first = W.baseFormat.replace("{0}", baseName);
        await B.waitFor(function () { return JSON.stringify(choices()) === JSON.stringify([first, W.mode, W.off, W.color]); }, 5000,
            "Other Lights' four choices on the layer");
        out.notes.push("a press on the layer's chip moved the card to the layer, Other Lights offers 4 choices");

        B.step("colors on the layer");
        if (owned() !== 0) throw new Error("the new layer shows " + owned() + " colored lights");
        var swatch = Array.prototype.filter.call(one(card(), ".key-colors-paint", "the paint box").querySelectorAll(".lightbar-swatch"),
            function (x) { return x.title === "#00FF00"; })[0];
        if (!swatch) throw new Error("no #00FF00 swatch");
        await realClick(swatch, "the #00FF00 swatch");
        await holds(kc, function (o) { return o.PaintHex === "00FF00"; }, "PaintHex 00FF00");
        B.click(buttonOf(W.allKeys), W.allKeys);
        await holds(kc, function (o) { return o.HasSelection === true; }, "the keys selected");
        var keys = Number(/\d+/.exec(kc.SelectionSummary)[0]);
        var apply = buttonOf(W.apply);
        await B.waitFor(function () { return !apply.disabled; }, 3000, "Apply Color enabled");
        B.click(apply, W.apply);
        await B.waitFor(function () { return colored("rgb(0, 255, 0)") === keys; }, 5000, "the keys green on the layer");

        B.step("back to Base");
        await realClick(chips()[0], "Base's chip");
        await holds(kc, function (o) { return o.SelectedLayerMask === base.LayerMask && o.IsBaseLayer === true; }, "the card on Base");
        await B.waitFor(function () { return chipRadio(chips()[0]).checked && !chipRadio(chips()[1]).checked; }, 3000, "Base's chip checked");
        await B.waitFor(function () { return JSON.stringify(choices()) === JSON.stringify([W.mode, W.off, W.color]); }, 5000, "Other Lights' three choices on Base");
        await B.waitFor(function () { return colored("rgb(0, 255, 0)") === 0; }, 5000, "no green on Base");
        await realClick(chips()[1], "the layer's chip again");
        await holds(kc, function (o) { return o.SelectedLayerMask === mask; }, "the card on the layer again");
        await B.waitFor(function () { return colored("rgb(0, 255, 0)") === keys; }, 5000, "the layer's green again");
        out.notes.push("the layer's " + keys + " green keys show on the layer and not on Base");

        out.records.push({ line: 12426, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: with the Base layer alone no layer chip showed. A shift layer added through the box's Shift Layer window brought two chips, Base checked with no dot and the new layer with a dot in its color. A press on the layer's chip checked it, unchecked Base and set the card's SelectedLayerMask to the layer, and a press on Base's chip took the card back, read back on a fresh connection" });
        out.records.push({ line: 12458, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: on a shift layer Other Lights offered " + first + " first, then Same as Lightbar, Off and One Color, and on Base the last three, in PadForge's words" });
        out.records.push({ line: 12517, check: "stand-in run, a Ducky One 2 RGB stand-in on dummy_hcd: the " + keys + " keys colored on a shift layer showed in the picture on that layer and not on Base" });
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
