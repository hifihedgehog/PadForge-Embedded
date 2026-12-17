// Clicks the Crossfeed and Limiter lines of the Audio group's fold list
// (pages/pad-audio.js, PadPage.xaml 13057-13180 and 13339-13366) on a box
// with a DualSense: the test one that tools/linux-probe/uhid-persona.c
// makes. The run makes an Xbox controller holding that
// device, as Add a Controller's tiles make one (MainWindow.xaml.cs
// 6264-6281), opens its Lights & Sound section and reads each write back
// on a fresh connection. The page is the focused window throughout
// (focusPage), so a click moves the focus and raises blur as a person's
// does. What it checks:
// - The tray under the Sound Output card holds its five lines for a device
//   that runs the sound chain (SelectedDeviceHasDspChain, PadViewModel.cs
//   6731-6745), in the markup's order, and the two this run works have
//   their words and their glyphs' stand-ins at the measured sizes.
// - Crossfeed: the line's summary names the level (IndexTextConverter).
//   The picker lists the ten levels, each preset's cutoff and feed after
//   its name, writes the level by its place, and its reset gives Off
//   (PadViewModel.AudioDsp.cs 234-237). Cutoff and Feed show for Custom
//   alone (DeviceSlotConfig.cs 405), each typed and slid, held to its
//   range by the setter, and reset to libbs2b's 700 Hz and 4.5 dB
//   (244-252).
// - Limiter: the switch on the line writes AudioLimiterEnabled, lights the
//   icon while on and lets the line open only then, with the Ceiling row
//   (13353-13364), typed, slid, held to 5 to 100 and reset to 98. The
//   switch's reset turns the limiter on (270-278).
// The controller is deleted at the end, whatever happened before. Run it
// with the settings copied first and put back after, and the
// test DualSense running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell, UI = window.BoxUI;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, cfgId = null;
    var wasOpen = {}, lines = {};
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    var MIDDOT = String.fromCharCode(0xB7);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        hz: "Hz", // 125
        crossfeed: "Crossfeed", // 5429
        crossfeedTip: "Mixes a little of each channel into the other, the way speakers reach both ears. Eases " +
            "hard-panned game audio over headphones. Skipped on the speaker paths, which carry a mono mix.", // 5430
        levels: ["Off", "Low", "Medium", "High", "Low (Easy)", "Medium (Easy)", "High (Easy)", "Jan Meier", "bs2b Default",
            "Custom"], // 5431-5439, Jan Meier from the markup
        cut: "Cutoff", // 5440
        feed: "Feed", // 5442
        cutReset: "Reset Cutoff", // 5444
        feedReset: "Reset Feed", // 5445
        limiter: "Limiter", // 5477
        limiterTip: "Holds the signal under the ceiling. Worth leaving on whenever a band is boosted, because the " +
            "audio is encoded after this and clipping the encoder sounds far worse than the boost sounds better.", // 5478
        ceiling: "Ceiling", // 5479
        crossfeedReset: "Reset Crossfeed", // 5481
        limiterReset: "Reset Limiter", // 5484
        ceilingReset: "Reset Ceiling" // 5485
    };
    // The cutoff and feed each preset's item shows (13094-13139).
    var SPECS = ["", "360 Hz|6.0 dB", "500 Hz|4.5 dB", "700 Hz|3.0 dB", "360 Hz|8.4 dB", "500 Hz|7.2 dB",
        "C. Moy|700 Hz|6.0 dB", "650 Hz|9.5 dB", "700 Hz|4.5 dB", ""].map(function (s) {
        return s ? "  " + s.split("|").join(" " + MIDDOT + " ") : "";
    });

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function P() { return M.byId(padId); }
    function C() { return M.byId(cfgId); }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function group() { var l = lights(); return l && l.querySelector('[data-name="TabAudio"]'); }
    function card() { var g = group(); return g && g.querySelector(".audio-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function same(o, props, want) { return !!o && props.every(function (p, i) { return o[p] === want[i]; }); }

    // The members of an object hold want on the page's model, then on a
    // fresh connection.
    async function holds(id, props, want, what) {
        try {
            await B.waitFor(function () { return same(M.byId(id), props, want); }, 6000, what);
        } catch (e) {
            var c = M.byId(id);
            throw new Error(String(e && e.message || e) + ": the page's model reads " + props.map(function (p) { return c && c[p]; }).join(","));
        }
        var f = await B.fresh(), o = f.obj(id);
        if (!same(o, props, want))
            throw new Error(what + ": a fresh connection reads " + props.map(function (p) { return o && o[p]; }).join(","));
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function tray() { return one(card(), ":scope > .fold-list.part-tray", "the card's fold list"); }
    function lineBy(key) { return one(tray(), ':scope > .fold-card[data-state-key="' + key + '"]', "the line " + key); }
    function rowOf(scope, sel, what) {
        var e = scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e.closest(".setting-row");
    }
    function sliderIn(row, what) { return one(row, "input.ui-slider", what + "'s slider"); }
    function boxIn(row, what) { return one(row, "input.field-value-edit", what + "'s box"); }
    function resetIn(row, tip, what) {
        var b = one(row, 'button[data-ui="ResetButton"]', what + "'s reset");
        if (b.title !== tip) throw new Error(what + "'s reset reads " + JSON.stringify(b.title));
        return b;
    }
    async function opened(line, what) {
        if (!line.classList.contains("expanded")) B.click(one(line, ":scope > .fold-line > .fold-head", what + "'s head"), what + "'s head");
        await B.waitFor(function () { return line.classList.contains("expanded"); }, 3000, what + " to open");
    }
    // A line's words and icon: its header, its tooltip, and the symbol its
    // stand-in draws at the size web/README.md's ink rule gives.
    function lineWords(line, header, tip, symbol, size, what) {
        var head = one(line, ":scope > .fold-line > .fold-head", what + "'s head");
        var words = one(line, ":scope > .fold-line > .fold-header", what + "'s header").textContent;
        if (words !== header || head.getAttribute("aria-label") !== header || head.title !== tip)
            throw new Error(what + " reads " + JSON.stringify([words, head.getAttribute("aria-label"), head.title]));
        if (line.getAttribute("data-symbol") !== symbol || line.getAttribute("data-size") !== size)
            throw new Error(what + "'s icon is " + line.getAttribute("data-symbol") + " at " + line.getAttribute("data-size"));
        if (!one(line, ":scope > .fold-line > .fold-icon", what + "'s icon").querySelector("svg path"))
            throw new Error(what + "'s icon draws no path");
    }

    try {
        if (!B || !M || !S || !UI) throw new Error("the kit, the page's model, the shell or the controls are missing");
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
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAudio === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with the Audio group");
        padId = pad.$id;
        cfgId = pad.DeviceConfig.$id;
        if (pad.SelectedDeviceHasDspChain !== true) throw new Error("SelectedDeviceHasDspChain reads " + pad.SelectedDeviceHasDspChain);
        out.notes.push("made slot " + pi + ", whose device runs the sound chain");

        // -- The section opens: the tray and its lines --
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button");
            return b.length > 4 && b;
        }, 10000, "the section strip");
        B.click(strip[4], "Lights & Sound");
        B.step("the tray");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Sound Output card");
        var keys = Array.prototype.map.call(tray().querySelectorAll(":scope > .fold-card:not([hidden])"), function (l) {
            return l.getAttribute("data-state-key");
        });
        if (keys.join(",") !== "Pad.Sound.Crossfeed,Pad.Sound.Eq,Pad.Sound.Limiter,Pad.Sound.Macros,Pad.Sound.Packages") throw new Error("the tray shows " + keys.join(","));
        if (tray().previousElementSibling !== one(card(), ":scope > .more-row", "the card's More row"))
            throw new Error("the tray does not follow the More row");
        lines.cf = lineBy("Pad.Sound.Crossfeed");
        lines.lim = lineBy("Pad.Sound.Limiter");
        wasOpen.cf = lines.cf.classList.contains("expanded");
        wasOpen.lim = lines.lim.classList.contains("expanded");
        lineWords(lines.cf, W.crossfeed, W.crossfeedTip, "Headphones24", "18.93", "the Crossfeed line");
        lineWords(lines.lim, W.limiter, W.limiterTip, "TopSpeed24", "16.51", "the Limiter line");
        if (lines.cf.hasAttribute("data-on")) throw new Error("the Crossfeed line's icon is lit, with no IsOn bound");

        // -- Crossfeed --
        B.step("Crossfeed");
        await holds(cfgId, ["AudioCrossfeedLevel", "AudioCrossfeedIsCustom", "AudioCrossfeedCutHz", "AudioCrossfeedFeedDb"],
            [0, false, 700, 4.5], "Crossfeed at the start");
        if (lines.cf.getAttribute("data-summary") !== W.levels[0]) throw new Error("the Crossfeed line's summary reads " + lines.cf.getAttribute("data-summary"));
        await opened(lines.cf, "the Crossfeed line");
        var picker = one(lines.cf, 'select[aria-label="' + W.crossfeed + '"]', "the level's picker");
        var lRow = picker.closest(".setting-row");
        if (one(lRow, ".dz-label", "the level's label").textContent !== W.crossfeed) throw new Error("the level's label is wrong");
        if (picker.getAttribute("data-tip") !== W.crossfeedTip) throw new Error("the level's picker has no tooltip");
        var texts = Array.prototype.map.call(picker.options, function (o) { return o.textContent; });
        var want = W.levels.map(function (n, i) { return n + SPECS[i]; });
        if (texts.join("|") !== want.join("|")) throw new Error("the level's items read " + JSON.stringify(texts));
        var custom = rowOf(lines.cf, 'input.ui-slider[aria-label="' + W.cut + '"]', "Cutoff's slider").parentNode;
        if (shown(custom)) throw new Error("the custom knobs show at Off");
        await B.comboPick(picker, function (o) { return o.value === "1"; }, "the level's picker");
        await holds(cfgId, ["AudioCrossfeedLevel", "AudioCrossfeedIsCustom"], [1, false], "Low picked");
        // The closed box shows the picked item as the list draws it: the
        // name, then the spec in its own part.
        await B.waitFor(function () {
            var spec = picker.boxCombo.box.querySelector(".crossfeed-spec");
            return spec && spec.textContent === SPECS[1] && picker.boxCombo.box.textContent.indexOf(W.levels[1]) === 0;
        }, 3000, "the closed box drawing Low with its spec");
        var specColor = getComputedStyle(picker.boxCombo.box.querySelector(".crossfeed-spec")).color;
        var nameColor = getComputedStyle(picker.boxCombo.box.querySelector(".crossfeed-item > span")).color;
        if (specColor === nameColor) throw new Error("the spec is drawn in the name's color");
        if (lines.cf.getAttribute("data-summary") !== W.levels[1]) throw new Error("the summary reads " + lines.cf.getAttribute("data-summary") + " at Low");
        if (shown(custom)) throw new Error("the custom knobs show at Low");
        await B.comboPick(picker, function (o) { return o.value === "9"; }, "the level's picker");
        await holds(cfgId, ["AudioCrossfeedLevel", "AudioCrossfeedIsCustom"], [9, true], "Custom picked");
        await B.waitFor(function () { return shown(custom); }, 3000, "the custom knobs at Custom");
        rec(13080, "the level's picker lists Off, the eight presets with the cutoff and feed after each name, and Custom, "
            + "writes 1 for Low and 9 for Custom by place, draws the pick with its spec in the tertiary color in the closed "
            + "box, and the line's summary follows the level. Read on a fresh connection");

        // Cutoff: a whole number of Hz, 300 to 2000.
        var cRow = rowOf(lines.cf, 'input.ui-slider[aria-label="' + W.cut + '"]', "Cutoff's slider");
        var cLabel = one(cRow, ".dz-label", "Cutoff's label");
        if (cLabel.textContent !== W.cut || !cLabel.classList.contains("dz-sub-label")) throw new Error("Cutoff's label reads " + cLabel.textContent);
        if (one(cRow, ".dz-percent", "Cutoff's unit").textContent !== W.hz) throw new Error("Cutoff's unit is wrong");
        await B.typeThenLeave(boxIn(cRow, "Cutoff"), "1234", "Cutoff's box");
        await holds(cfgId, ["AudioCrossfeedCutHz"], [1234], "Cutoff 1234 from its box");
        await B.slide(sliderIn(cRow, "Cutoff"), 456.5, "Cutoff's slider");
        await holds(cfgId, ["AudioCrossfeedCutHz"], [456], "Cutoff 456 from 456.5 on its slider");
        await B.typeThenLeave(boxIn(cRow, "Cutoff"), "5000", "Cutoff's box");
        await holds(cfgId, ["AudioCrossfeedCutHz"], [2000], "Cutoff held to 2000");
        await B.waitFor(function () { return boxIn(cRow, "Cutoff").value === "2000"; }, 3000, "Cutoff's box reading 2000");
        B.click(resetIn(cRow, W.cutReset, "Cutoff"), "Cutoff's reset");
        await holds(cfgId, ["AudioCrossfeedCutHz"], [700], "Cutoff's reset");
        rec(13155, "Cutoff, shown at Custom, writes 1234 from its box, 456 from 456.5 on its slider, a half going to the even "
            + "neighbor, 2000 for a typed 5000, which its box then reads, and its reset puts 700 back. Read on a fresh "
            + "connection");

        // Feed: dB to a tenth, 1 to 15, shown as "0.0".
        var fRow = rowOf(lines.cf, 'input.ui-slider[aria-label="' + W.feed + '"]', "Feed's slider");
        if (one(fRow, ".dz-percent", "Feed's unit").textContent !== "dB") throw new Error("Feed's unit is wrong");
        if (boxIn(fRow, "Feed").value !== "4.5") throw new Error("Feed's box reads " + boxIn(fRow, "Feed").value);
        await B.typeThenLeave(boxIn(fRow, "Feed"), "7.25", "Feed's box");
        await holds(cfgId, ["AudioCrossfeedFeedDb"], [7.25], "Feed 7.25 from its box");
        await B.waitFor(function () { return boxIn(fRow, "Feed").value === "7.3"; }, 3000, "Feed's box reading 7.3");
        await B.slide(sliderIn(fRow, "Feed"), 9.5, "Feed's slider");
        await holds(cfgId, ["AudioCrossfeedFeedDb"], [9.5], "Feed 9.5 from its slider");
        await B.typeThenLeave(boxIn(fRow, "Feed"), "0.2", "Feed's box");
        await holds(cfgId, ["AudioCrossfeedFeedDb"], [1], "Feed held to 1");
        await B.waitFor(function () { return boxIn(fRow, "Feed").value === "1.0"; }, 3000, "Feed's box reading 1.0");
        B.click(resetIn(fRow, W.feedReset, "Feed"), "Feed's reset");
        await holds(cfgId, ["AudioCrossfeedFeedDb"], [4.5], "Feed's reset");
        rec(13166, "Feed, shown at Custom, writes 7.25 from its box, which then reads 7.3, 9.5 from its slider, 1 for a "
            + "typed 0.2, which its box reads as 1.0, and its reset puts 4.5 back. Read on a fresh connection");

        B.click(resetIn(lRow, W.crossfeedReset, "the level"), "the level's reset");
        await holds(cfgId, ["AudioCrossfeedLevel", "AudioCrossfeedIsCustom"], [0, false], "the level's reset");
        await B.waitFor(function () { return !shown(custom) && lines.cf.getAttribute("data-summary") === W.levels[0]; }, 3000,
            "the custom knobs hidden and the summary Off after the reset");
        out.notes.push("the level's reset gave Off, hid the custom knobs and put Off on the line");

        // -- Limiter --
        B.step("Limiter");
        await holds(cfgId, ["AudioLimiterEnabled", "AudioLimiterCeiling"], [true, 98], "the limiter at the start");
        var sw = one(lines.lim, ":scope > .fold-line > .fold-end .fold-switch", "the limiter's switch");
        var swInput = one(sw, 'input[type="checkbox"][aria-label="' + W.limiter + '"]', "the limiter's switch box");
        var swBox = swInput.closest("label.switch-check-box");
        var swReset = one(sw, 'button[data-ui="ResetButton"]', "the switch's reset");
        if (swReset.title !== W.limiterReset) throw new Error("the switch's reset reads " + swReset.title);
        if (!lines.lim.hasAttribute("data-on") || lines.lim.getAttribute("data-can-open") !== "true")
            throw new Error("the line reads on " + lines.lim.hasAttribute("data-on") + ", can open " + lines.lim.getAttribute("data-can-open"));
        await opened(lines.lim, "the Limiter line");
        var gRow = rowOf(lines.lim, 'input.ui-slider[aria-label="' + W.ceiling + '"]', "Ceiling's slider");
        if (!shown(gRow)) throw new Error("Ceiling is hidden with the limiter on");
        if (one(gRow, ".dz-percent", "Ceiling's unit").textContent !== "%") throw new Error("Ceiling's unit is wrong");
        await B.typeThenLeave(boxIn(gRow, "Ceiling"), "50", "Ceiling's box");
        await holds(cfgId, ["AudioLimiterCeiling"], [50], "Ceiling 50 from its box");
        await B.slide(sliderIn(gRow, "Ceiling"), 75.5, "Ceiling's slider");
        await holds(cfgId, ["AudioLimiterCeiling"], [76], "Ceiling 76 from 75.5 on its slider");
        await B.typeThenLeave(boxIn(gRow, "Ceiling"), "200", "Ceiling's box");
        await holds(cfgId, ["AudioLimiterCeiling"], [100], "Ceiling held to 100");
        B.click(resetIn(gRow, W.ceilingReset, "Ceiling"), "Ceiling's reset");
        await holds(cfgId, ["AudioLimiterCeiling"], [98], "Ceiling's reset");
        rec(13353, "Ceiling, shown while the limiter is on, writes 50 from its box, 76 from 75.5 on its slider, 100 for a "
            + "typed 200, and its reset puts 98 back. Read on a fresh connection");

        // The switch off: the icon goes steel, the line cannot open and its
        // row goes, its chevron hidden.
        await realClick(swBox, "the limiter's switch");
        await holds(cfgId, ["AudioLimiterEnabled"], [false], "the limiter off from its switch");
        await B.waitFor(function () {
            return !lines.lim.hasAttribute("data-on") && lines.lim.getAttribute("data-can-open") === "false" && !shown(gRow);
        }, 3000, "the line steel and closed with the limiter off");
        var chev = one(lines.lim, ":scope > .fold-line > .fold-chevron", "the line's chevron");
        if (getComputedStyle(chev).visibility !== "hidden") throw new Error("the chevron shows on a line that cannot open");
        if (one(lines.lim, ":scope > .fold-line > .fold-head", "the line's head").tabIndex !== -1) throw new Error("the head keeps its Tab stop");
        rec(13344, "the switch on the line writes false and true as clicked. Off, the icon goes steel, the line shows no "
            + "chevron, takes no Tab stop and hides Ceiling. Read on a fresh connection");
        B.click(swReset, "the switch's reset");
        await holds(cfgId, ["AudioLimiterEnabled"], [true], "the switch's reset");
        await B.waitFor(function () {
            return lines.lim.hasAttribute("data-on") && lines.lim.getAttribute("data-can-open") === "true" && shown(gRow);
        }, 3000, "the line lit and open again");
        if (!swInput.checked) throw new Error("the switch shows off after its reset");
        rec(13348, "the switch's reset turns the limiter back on, which lights the icon and shows Ceiling under the line "
            + "again, its open state kept. Read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            // The slot's PadViewModel and the device's settings outlive the
            // controller, so a run that stopped part way puts them back.
            if (padId != null && !out.ok && P() && C()) {
                ["ResetCrossfeedCommand", "ResetCrossfeedCutCommand", "ResetCrossfeedFeedCommand", "ResetLimiterCommand",
                    "ResetLimiterCeilingCommand"].forEach(function (c) { M.invoke(P(), c); });
            }
            ["cf", "lim"].forEach(function (k) {
                var l = lines[k];
                if (l && wasOpen[k] === false && l.boxFold && l.boxFold.expanded) l.boxFold.expand(false);
            });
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
