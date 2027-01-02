// Clicks the Parametric EQ line of the Audio group's fold list
// (pages/pad-audio.js, PadPage.xaml 13181-13338) on a box with a
// DualSense: the test one that tools/linux-probe/uhid-persona.c makes on
// a board. The run makes an Xbox controller holding that device, as Add
// a Controller's tiles make one (MainWindow.xaml.cs 6264-6281 at bb59658c8), opens its
// Lights & Sound section and reads each write back on a fresh connection.
// The page is the focused window throughout (focusPage). What it checks:
// - The tray holds Crossfeed, Parametric EQ and Limiter in the markup's
//   order. The EQ line's words, hint and icon, its switch, which lights
//   the icon and lets the line open only while on, and Preamp (DeviceSlot
//   Config.cs 448-456), typed, slid, held to -30 to 12 and reset to 0.
// - Add Band adds rows of PadForge's defaults (PadForge.Engine/Sound/EqBand.cs),
//   which the box encodes into AudioEqBands (EqBandCodec). A row's boxes
//   write as they lose the focus, held by the band's setters
//   (PadViewModel.AudioDsp.cs 331-357) and shown as floats in "0.##" and
//   "0.###", each clear of its box's border and whole. Its picker, check
//   box and five resets (SettingResetCommands.cs 1333-1380), and Remove
//   Band. In a card too narrow for one line a row takes two, the grid's
//   head is gone and each field has its name over it.
// - The curve: its grid, numbers, line and a handle per band, hollow for a
//   band that is off. A drag of a handle writes the frequency and gain the
//   pointer's place gives (EqCurveControl.cs 283-294), and the wheel over
//   it scales Q by 1.15 (322-330). The wheel is a WheelEvent the script
//   raises on the curve, since cdp.py's mouse sends no wheel. A press away
//   from every handle leaves the focus where it was, and a press on one
//   takes it (270-281).
// - Import from Clipboard with a profile, with blank text, with a text
//   that names no filter and with the curve of a GraphicEQ.txt, and Import
//   from File with a ParametricEQ.txt the script hands the page's file
//   picker, each with the box's words under
//   the buttons (PadViewModel.AudioDsp.cs 130-232). The browser keeps the
//   computer's clipboard from the page, so Import from Clipboard opens a
//   window that takes the paste, whose Import needs a text and whose Cancel
//   imports nothing.
// - Clear, and the line's reset, which turns the EQ off, sets the preamp
//   to 0 and clears the bands (259-268).
// The run's controller is deleted at the end, whatever happened before,
// and controllers already on the box stay. Run it
// with the settings copied first and put back after, and the
// test DualSense running. The restore starts the box again, which empties
// the box's clipboard. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell, UI = window.BoxUI;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, cfgId = null;
    var wasOpen = null, line = null, ownClick = HTMLInputElement.prototype.click;
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        enabled: "Enabled", // 75
        eq: "Parametric EQ", // 5446
        eqTip: "Per-band filters over the controller audio. Applied before the audio is encoded, so the limiter " +
            "below keeps a boosted band from clipping.", // 5447
        hint: "Preamp, bands, import", // 5448
        preamp: "Preamp", // 5449
        heads: ["On", "Type", "Frequency (Hz)", "Gain (dB)", "Q"], // 5451, 5452, 5459-5461
        types: ["Peak", "Low Shelf", "High Shelf", "High Pass", "Low Pass", "Notch"], // 5453-5458
        add: "Add Band", // 5462
        remove: "Remove Band", // 5463
        clear: "Clear", // 5464
        doImport: "Import", // 6496
        cancel: "Cancel", // 63
        fromClip: "Import from Clipboard", // 5465
        fromFile: "Import from File" + String.fromCharCode(0x2026), // 5467
        noFilters: "No filter lines in that profile. The current EQ is unchanged.", // 5849 at 18ff1ff16
        ok: "Imported {0} bands with a {1} dB preamp from {2}.", // 5471, {1:0.#} filled by the run
        clipLabel: "the clipboard", // 5476
        resetEq: "Reset Parametric EQ", // 5482
        resetPreamp: "Reset Preamp", // 5483
        curveTip: "Drag a point to move its frequency and gain. Roll the wheel over a point to widen or narrow it.", // 5486
        resets: ["Reset Enabled", "Reset Type", "Reset Frequency (Hz)", "Reset Gain (dB)", "Reset Q"] // SettingResetButton.cs 38-45
    };
    var PROFILE = "Preamp: -6.2 dB\nFilter 1: ON LSC Fc 105 Hz Gain 5.5 dB Q 0.70\n" +
        "Filter 2: ON PK Fc 1050 Hz Gain -3.5 dB Q 1.20\nFilter 3: OFF HSC Fc 10000 Hz Gain 2.0 dB Q 0.70\n";
    var FILE_PROFILE = "Preamp: -3.1 dB\nFilter 1: ON PK Fc 31 Hz Gain 4.0 dB Q 0.50\nFilter 2: ON HSC Fc 8000 Hz Gain -2.5 dB Q 0.71\n";
    // The example of Equalizer APO's reference, which PadForge's AutoEqProfileTests read too.
    var GRAPHIC = "GraphicEQ: 25 6; 40 4.5; 63 3; 100 1.5; 160 0; 250 0; 400 0; 630 0; 1000 0; 1600 0; 2500 0; 4000 0; 6300 1.5; 10000 3; 16000 3\n";

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function C() { return M.byId(cfgId); }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function card() { var l = lights(), g = l && l.querySelector('[data-name="TabAudio"]'); return g && g.querySelector(".audio-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function same(o, props, want) { return !!o && props.every(function (p, i) { return o[p] === want[i]; }); }
    function f32(v) { return typeof v === "number" ? Math.fround(v) : v; }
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
    // The bands as the box holds them, each member read as the float it is.
    function bandsOf(f) {
        return list(f ? f.get(padId, "EqBands") : P().EqBands).map(function (b) {
            b = f && b && b.$ref !== undefined ? f.obj(b.$ref) : b;
            return b ? [b.Enabled, b.Type, f32(b.FrequencyHz), f32(b.GainDb), f32(b.Q)].join(",") : "?";
        }).join("|");
    }
    function bandText(rows) {
        return rows.map(function (r) { return [r[0], r[1], Math.fround(r[2]), Math.fround(r[3]), Math.fround(r[4])].join(","); }).join("|");
    }
    async function bandsAre(rows, what) {
        var want = bandText(rows);
        try {
            await B.waitFor(function () { return bandsOf() === want; }, 6000, what);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": the page's model reads " + bandsOf());
        }
        var f = await B.fresh(), got = bandsOf(f);
        if (got !== want) throw new Error(what + ": a fresh connection reads " + got);
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function rows() { return all(line, ".eq-band"); }
    function boxOf(row, col) { return one(row.children[col], "input.text-box", "the box of column " + col); }
    function buttonBy(words) {
        var b = all(line, ".eq-buttons > button").filter(function (x) { return x.textContent === words; })[0];
        if (!b) throw new Error("no " + words + " button");
        return b;
    }
    // The paste window with the text in it (pages/pad-audio.js,
    // askForText), and its button of the given words pressed.
    function pasteBox() { return document.querySelector(".pr-dialog-layer .sdl-dialog textarea"); }
    async function pasted(text, words, blocked) {
        await realClick(buttonBy(W.fromClip), "Import from Clipboard");
        await B.waitFor(function () { return !!pasteBox(); }, 3000, "the paste window");
        var box = pasteBox(), frame = box.closest(".pr-dialog");
        var title = frame.querySelector(".pr-dlg-title");
        if (!title || title.textContent !== W.fromClip) throw new Error("the paste window is titled " + (title && title.textContent));
        if (document.activeElement !== box) throw new Error("the paste window's box has no focus");
        var by = function (w) { return all(frame, ".pr-dlg-foot button").filter(function (b) { return b.textContent === w; })[0]; };
        if (!by(W.doImport) || !by(W.cancel)) throw new Error("the paste window has no Import or no Cancel");
        if (!by(W.doImport).disabled) throw new Error("Import is on with nothing pasted");
        box.value = text;
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
        if (by(W.doImport).disabled !== !!blocked) throw new Error("Import is " + (blocked ? "on for" : "off with") + " " + JSON.stringify(text.slice(0, 20)));
        await realClick(by(words), "the paste window's " + words);
        await B.waitFor(function () { return !pasteBox(); }, 3000, "the paste window closed");
    }
    async function statusIs(words, what) {
        await B.waitFor(function () {
            var s = line.querySelector(".eq-status");
            return P().EqImportStatus === words && P().HasEqImportStatus === true && s && shown(s) && s.textContent === words;
        }, 6000, what);
        var f = await B.fresh();
        if (f.get(padId, "EqImportStatus") !== words) throw new Error(what + ": a fresh connection reads " + f.get(padId, "EqImportStatus"));
    }
    function curve() { return one(line, "svg.eq-curve", "the curve"); }
    function handles() { return all(curve(), "circle.eq-handle"); }
    function center(c) {
        var r = curve().getBoundingClientRect();
        return [r.left + Number(c.getAttribute("cx")), r.top + Number(c.getAttribute("cy"))];
    }
    // EqCurveControl's HzOf and DbOf (159-174) at a point in the page's
    // pixels, as floats, which the band's setters take.
    function hzAt(x) {
        var r = curve().getBoundingClientRect(), t = Math.min(1, Math.max(0, (x - r.left) / Math.max(1, r.width)));
        return Math.fround(Math.pow(10, Math.log10(20) + t * (Math.log10(20000) - Math.log10(20))));
    }
    function dbAt(y) {
        var r = curve().getBoundingClientRect();
        return Math.fround((0.5 - Math.min(1, Math.max(0, (y - r.top) / 190))) * 48);
    }

    try {
        if (!B || !M || !S || !UI) throw new Error("the kit, the page's model, the shell or the controls are missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        // Controllers already on the box stay, and the run's own is the one
        // that was not there before.
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        out.notes.push("controllers listed at the start: " + before.length);
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        out.notes.push("connected rows by the test DualSense's names: " + devs.length);
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceHasDspChain === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with the sound chain");
        padId = pad.$id;
        cfgId = pad.DeviceConfig.$id;
        out.notes.push("made slot " + pi + ", whose device runs the sound chain");

        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        await B.section(pi, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Sound Output card");
        await B.ownOffer();
        var tray = one(card(), ":scope > .fold-list.part-tray", "the card's fold list");
        var keys = all(tray, ":scope > .fold-card:not([hidden])").map(function (l) { return l.getAttribute("data-state-key"); });
        if (keys.join(",") !== "Pad.Sound.Crossfeed,Pad.Sound.Eq,Pad.Sound.Limiter,Pad.Sound.Macros,Pad.Sound.Packages") throw new Error("the tray shows " + keys.join(","));
        line = one(tray, ':scope > .fold-card[data-state-key="Pad.Sound.Eq"]', "the EQ line");
        wasOpen = line.classList.contains("expanded");

        // -- The line --
        B.step("the line");
        var head = one(line, ":scope > .fold-line > .fold-head", "the line's head");
        var words = [one(line, ":scope > .fold-line > .fold-header", "the header").textContent,
            one(line, ":scope > .fold-line > .fold-hint", "the hint").textContent, head.title];
        if (JSON.stringify(words) !== JSON.stringify([W.eq, W.hint, W.eqTip])) throw new Error("the line reads " + JSON.stringify(words));
        if (line.getAttribute("data-symbol") !== "DataBarVertical24" || line.getAttribute("data-size") !== "20.89")
            throw new Error("the line's icon is " + line.getAttribute("data-symbol") + " at " + line.getAttribute("data-size"));
        await holds(cfgId, ["AudioEqEnabled", "AudioEqPreampDb", "AudioEqBands"], [false, 0, ""], "the EQ at the start");
        await bandsAre([], "no bands at the start");
        if (line.hasAttribute("data-on") || line.getAttribute("data-can-open") !== "false")
            throw new Error("the line off reads on " + line.hasAttribute("data-on") + ", can open " + line.getAttribute("data-can-open"));
        var swInput = one(line, ':scope > .fold-line > .fold-end .fold-switch input[type="checkbox"]', "the line's switch");
        var swReset = one(line, ':scope > .fold-line > .fold-end .fold-switch button[data-ui="ResetButton"]', "the switch's reset");
        if (swInput.getAttribute("aria-label") !== W.eq || swReset.title !== W.resetEq) throw new Error("the switch reads " + swInput.getAttribute("aria-label") + " / " + swReset.title);
        await realClick(swInput.closest("label.switch-check-box"), "the EQ's switch");
        await holds(cfgId, ["AudioEqEnabled"], [true], "the EQ on from its switch");
        await B.waitFor(function () { return line.hasAttribute("data-on") && line.getAttribute("data-can-open") === "true"; }, 3000, "the line lit and able to open");
        if (!line.classList.contains("expanded")) B.click(head, "the line's head");
        await B.waitFor(function () { return line.classList.contains("expanded") && shown(curve()); }, 3000, "the line open with its curve");
        rec(13187, "the switch on the line writes true, which lights the icon and lets the line open with its settings. Read "
            + "on a fresh connection");

        // -- Preamp --
        B.step("Preamp");
        var pRow = one(line, 'input.ui-slider[aria-label="' + W.preamp + '"]', "Preamp's slider").closest(".setting-row");
        var pBox = one(pRow, "input.field-value-edit", "Preamp's box");
        await B.typeThenLeave(pBox, "-6.5", "Preamp's box");
        await holds(cfgId, ["AudioEqPreampDb"], [-6.5], "Preamp -6.5 from its box");
        await B.slide(one(pRow, "input.ui-slider", "Preamp's slider"), -12.3, "Preamp's slider");
        await holds(cfgId, ["AudioEqPreampDb"], [-12.3], "Preamp -12.3 from its slider");
        await B.waitFor(function () { return pBox.value === "-12.3"; }, 3000, "Preamp's box reading -12.3");
        await B.typeThenLeave(pBox, "20", "Preamp's box");
        await holds(cfgId, ["AudioEqPreampDb"], [12], "Preamp held to 12");
        await B.waitFor(function () { return pBox.value === "12"; }, 3000, "Preamp's box reading 12");
        var pReset = one(pRow, 'button[data-ui="ResetButton"]', "Preamp's reset");
        if (pReset.title !== W.resetPreamp) throw new Error("Preamp's reset reads " + pReset.title);
        B.click(pReset, "Preamp's reset");
        await holds(cfgId, ["AudioEqPreampDb"], [0], "Preamp's reset");
        await B.waitFor(function () { return pBox.value === "0"; }, 3000, "Preamp's box reading 0");
        rec(13197, "Preamp writes -6.5 from its box, -12.3 from its slider, which its box shows as -12.3, 12 for a typed 20, "
            + "and its reset puts 0 back, the box showing 0. Read on a fresh connection");

        // -- Add Band and the rows --
        B.step("Add Band");
        var headWords = all(line, ".eq-head > .eq-col-head").map(function (e) { return e.textContent; });
        if (JSON.stringify(headWords) !== JSON.stringify(W.heads)) throw new Error("the grid's head reads " + JSON.stringify(headWords));
        var fromFileB = buttonBy(W.fromFile), fromClipB = buttonBy(W.fromClip);
        var order = all(line, ".eq-buttons > button").map(function (b) { return b.textContent; });
        if (JSON.stringify(order) !== JSON.stringify([W.add, W.fromFile, W.fromClip, W.clear])) throw new Error("the buttons read " + JSON.stringify(order));
        if (fromFileB.disabled || fromClipB.disabled) throw new Error("an import button is disabled");
        // Each new row stands over the buttons and moves them down, so the
        // second press waits for the first band's row.
        var dflt = [true, "Peaking", 1000, 0, 0.707];
        await realClick(buttonBy(W.add), "Add Band");
        await bandsAre([dflt], "one default band");
        await B.waitFor(function () { return rows().length === 1; }, 3000, "the first band's row");
        await realClick(buttonBy(W.add), "Add Band");
        await bandsAre([dflt, dflt], "two default bands");
        await holds(cfgId, ["AudioEqBands"], ["PK:1000:0:0.707:1|PK:1000:0:0.707:1"], "the two bands encoded");
        await B.waitFor(function () { return rows().length === 2 && handles().length === 2; }, 3000, "two rows and two handles");
        var r0 = rows()[0];
        if ([2, 3, 4].map(function (c) { return boxOf(r0, c).value; }).join(" ") !== "1000 0 0.707")
            throw new Error("the first row's boxes read " + [2, 3, 4].map(function (c) { return boxOf(r0, c).value; }).join(" "));
        var tips = all(r0, 'button[data-ui="SettingResetButton"]').map(function (b) { return b.title; });
        if (JSON.stringify(tips) !== JSON.stringify(W.resets)) throw new Error("the row's resets read " + JSON.stringify(tips));
        var typeSel = one(r0.children[1], "select", "the row's type picker");
        var typeWords = Array.prototype.map.call(typeSel.options, function (o) { return o.textContent; });
        if (JSON.stringify(typeWords) !== JSON.stringify(W.types)) throw new Error("the type picker lists " + JSON.stringify(typeWords));
        rec(13307, "Add Band adds a row each press of PadForge's defaults, on, Peak, 1000 Hz, 0 dB and Q 0.707, which the box "
            + "encodes into AudioEqBands as PK:1000:0:0.707:1, and the curve draws a handle for each. Read on a fresh connection");

        // -- A row's boxes, picker, check box and resets --
        B.step("a row");
        await B.typeThenLeave(boxOf(r0, 2), "250.125", "the first row's Frequency");
        await B.typeThenLeave(boxOf(r0, 3), "3.456", "the first row's Gain");
        await B.typeThenLeave(boxOf(r0, 4), "1.23456", "the first row's Q");
        await bandsAre([[true, "Peaking", 250.125, 3.456, 1.23456], dflt], "the first row's three boxes");
        await B.waitFor(function () { return [2, 3, 4].map(function (c) { return boxOf(r0, c).value; }).join(" ") === "250.13 3.46 1.235"; }, 3000,
            "the boxes showing 250.13, 3.46 and 1.235");
        await B.typeThenLeave(boxOf(r0, 2), "30000", "the first row's Frequency");
        await B.typeThenLeave(boxOf(r0, 3), "-50", "the first row's Gain");
        await B.typeThenLeave(boxOf(r0, 4), "0", "the first row's Q");
        await bandsAre([[true, "Peaking", 21600, -30, 0.05], dflt], "the setters' clamps");
        await B.waitFor(function () { return [2, 3, 4].map(function (c) { return boxOf(r0, c).value; }).join(" ") === "21600 -30 0.05"; }, 3000,
            "the boxes showing 21600, -30 and 0.05");
        out.notes.push("the bands have a room of " + Math.round(r0.getBoundingClientRect().width));
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "bands" })); await B.sleep(500); }
        [2, 3, 4].forEach(function (c) {
            var b = boxOf(r0, c), lead = parseFloat(getComputedStyle(b).paddingInlineStart);
            if (lead < 8 || b.scrollWidth > b.clientWidth)
                throw new Error("column " + c + "'s number starts " + lead + " from its box's border and takes " + b.scrollWidth + " of " + b.clientWidth);
        });
        B.step("a wide card and narrow ones");
        function over() { return Array.prototype.map.call(r0.children, function (cell) { var n = cell.querySelector(".eq-field-name"); return shown(n) ? n.textContent.trim() : null; }); }
        var gridHead = one(line, ".eq-head", "the grid's head");
        try {
            await B.viewSize(1200, 1000);
            await B.sleep(300);
            var rooms = [r0.getBoundingClientRect().width];
            if (!shown(gridHead) || over().some(function (n) { return n !== null; })) throw new Error("bands with a room of " + Math.round(rooms[0]) + " have the names " + JSON.stringify(over()) + " over their fields, and the grid's head " + (shown(gridHead) ? "shows" : "is gone"));
            for (var wide of [1600, 600, 360]) {
                await B.viewSize(wide, 1000);
                await B.sleep(300);
                var box = r0.getBoundingClientRect(), room = "with a room of " + Math.round(box.width);
                rooms.push(box.width);
                if (shown(gridHead)) throw new Error(room + " the bands keep the grid's head");
                if (JSON.stringify(over()) !== JSON.stringify(W.heads.concat([""]))) throw new Error(room + " over the fields stands " + JSON.stringify(over()));
                Array.prototype.forEach.call(r0.children, function (cell, at) {
                    var n = cell.querySelector(".eq-field-name").getBoundingClientRect(), f = cell.lastElementChild.getBoundingClientRect();
                    if (f.height < 1 || n.bottom > f.top + 0.5 || f.right > box.right + 0.5 || f.left < box.left - 0.5) throw new Error(room + " field " + at + " stands from " + (f.left - box.left).toFixed(1) + " to " + (f.right - box.left).toFixed(1) + ", " + (f.top - n.bottom).toFixed(1) + " under its name");
                });
                [2, 3, 4].forEach(function (c) { var b = boxOf(r0, c); if (b.scrollWidth > b.clientWidth) throw new Error(room + " column " + c + "'s number takes " + b.scrollWidth + " of " + b.clientWidth); });
                if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "room-" + Math.round(box.width) })); await B.sleep(500); }
            }
            out.notes.push("the bands on one line with a room of " + Math.round(rooms[0]) + ", on two with " + rooms.slice(1).map(Math.round).join(", "));
        } finally { await B.viewSize(); }
        await B.sleep(300);
        rec(13283, "the row's Frequency box writes 250.125, shown as 250.13, and 21600 for a typed 30000. Read on a fresh connection");
        rec(13288, "the row's Gain box writes 3.456, shown as 3.46, and -30 for a typed -50. Read on a fresh connection");
        rec(13293, "the row's Q box writes 1.23456, shown as 1.235, and 0.05 for a typed 0. Read on a fresh connection");
        await B.comboPick(typeSel, function (o) { return o.value === "LowShelf"; }, "the row's type picker");
        var check = one(r0.children[0], 'label.ui-check input[type="checkbox"]', "the row's check box");
        if (check.getAttribute("aria-label") !== W.enabled) throw new Error("the check box is named " + check.getAttribute("aria-label"));
        await realClick(check.closest("label"), "the row's check box");
        await bandsAre([[false, "LowShelf", 21600, -30, 0.05], dflt], "Low Shelf picked and the band off");
        // A handle's fill is in its style, the look's curve color or none
        // (pages/pad-audio.js, draw).
        await B.waitFor(function () { return handles()[0].style.fill === "none" && handles()[1].style.fill !== "none"; }, 3000,
            "the first handle hollow");
        var curveInk = getComputedStyle(one(curve(), "path.eq-line", "the curve's line")).stroke;
        var wantInk = getComputedStyle(document.documentElement).getPropertyValue("--EmberCurveColor").trim();
        out.notes.push("the curve's line is drawn in " + curveInk + ", the look's EmberCurveColor " + wantInk + ", and the lit handle in "
            + getComputedStyle(handles()[1]).fill);
        if (curveInk === "none" || !curveInk) throw new Error("the curve's line has no color");
        rec(13271, "the row's picker lists the six types by PadForge's names and writes LowShelf for Low Shelf. Read on a fresh connection");
        rec(13261, "the row's check box writes false, and the curve draws that band's handle hollow, and the On reset beside it "
            + "puts true back. Read on a fresh connection");
        var resets = all(r0, 'button[data-ui="SettingResetButton"]');
        for (var k = 0; k < resets.length; k++) B.click(resets[k], W.resets[k]);
        await bandsAre([dflt, dflt], "the row's five resets");
        rec(13270, "the row's Type reset puts Peaking back. Read on a fresh connection");
        rec(13282, "the row's Frequency reset puts 1000 back. Read on a fresh connection");
        rec(13287, "the row's Gain reset puts 0 back. Read on a fresh connection");
        rec(13292, "the row's Q reset puts 0.707 back. Read on a fresh connection");

        // -- The curve --
        B.step("the curve");
        var host = one(line, ".eq-curve-host", "the curve's host");
        if (host.title !== W.curveTip) throw new Error("the curve's tooltip reads " + host.title);
        var cv = curve(), cr = cv.getBoundingClientRect();
        if (Math.round(cr.height) !== 190) throw new Error("the curve is " + cr.height + " tall");
        var vlines = all(cv, "line.eq-grid").filter(function (l) { return l.getAttribute("x1") === l.getAttribute("x2"); });
        var labels = all(cv, "text.eq-label").map(function (t) { return t.textContent; });
        if (vlines.length !== 10 || all(cv, "line.eq-zero").length !== 1) throw new Error(vlines.length + " frequency lines and " + all(cv, "line.eq-zero").length + " zero lines");
        if (labels.join(" ") !== "20 50 100 200 500 1k 2k 5k 10k 20k -24 -12 +12 +24") throw new Error("the curve's numbers read " + labels.join(" "));
        var pathD = one(cv, "path.eq-line", "the curve's line").getAttribute("d");
        if (pathD.split(/[ML]/).length - 1 !== Math.max(64, Math.floor(cr.width)) + 1) throw new Error("the line has " + (pathD.split(/[ML]/).length - 1) + " points");
        // On a narrow card the last frequency, which stands before its line,
        // has no room beside the one at its left.
        host.style.width = "300px";
        await B.waitFor(function () { var r = curve().getBoundingClientRect(); return Math.round(r.width) === 300 && all(curve(), "text.eq-label").length < 14; }, 5000, "the curve at a width of 300");
        var below = all(curve(), "text.eq-label").filter(function (t) { return /^\d+k?$/.test(t.textContent); }).map(function (t) {
            var r = t.getBoundingClientRect();
            return { text: t.textContent, left: r.left, right: r.right };
        }).sort(function (a, b) { return a.left - b.left; });
        below.forEach(function (t, i) {
            if (i && t.left < below[i - 1].right + 1) throw new Error(below[i - 1].text + " and " + t.text + " touch at a width of 300");
        });
        var read = below.map(function (t) { return t.text; }).join(" ");
        if (read !== "20 50 100 200 500 1k 2k 5k 10k") throw new Error("at a width of 300 the frequencies read " + read);
        host.style.width = "";
        await B.waitFor(function () { return Math.round(curve().getBoundingClientRect().width) === Math.round(cr.width) && all(curve(), "text.eq-label").length === 14; }, 5000, "the curve at its own width again");
        cv = curve();
        // A dark look has a veil, light lines and white rings there. On a light
        // one they are in the theme's own colors (EqCurveControl.Look).
        var looks = M.root().Main.Settings, look = looks.SelectedThemeIndex, parts = [["rect.eq-ground", "fill", "--SteelFieldBrush"], ["line.eq-grid", "stroke", "--SteelMarkBrush"],
            ["line.eq-zero", "stroke", "--TextFillColorTertiaryBrush"], ["circle.eq-handle", "stroke", "--TextFillColorPrimaryBrush"]];
        function inks() { return parts.map(function (p) { return getComputedStyle(curve().querySelector(p[0]))[p[1]]; }).join(" "); }
        async function wears(index, theme) {
            M.set(looks, "SelectedThemeIndex", index);
            await B.waitFor(function () { return document.documentElement.getAttribute("data-theme") === theme; }, 10000, "the " + theme + " look");
        }
        var onDark = inks();
        await wears(1, "Light");
        try {
            var probe = host.appendChild(document.createElement("i"));
            var own = parts.map(function (p) { probe.style.color = "var(" + p[2] + ")"; return getComputedStyle(probe).color; }).join(" ");
            probe.remove();
            if (inks() !== own) throw new Error("on a light look the curve has " + inks() + " and not " + own);
            if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "light" })); await B.sleep(500); }
        } finally { await wears(look, "Dark"); }
        if (inks() !== onDark || !/^rgba\(0, 0, 0, 0\.1[89]\d*\) rgba\(200, 200, 200, 0\.2\d*\) rgba\(200, 200, 200, 0\.4\d*\) rgb\(255, 255, 255\)$/.test(onDark)) throw new Error("on a dark look the curve has " + onDark);
        // A press away from every handle leaves the focus where it was.
        document.activeElement && document.activeElement.blur && document.activeElement.blur();
        await B.mouse("mouseMoved", cr.left + 4, cr.top + 4, 0);
        await B.mouse("mousePressed", cr.left + 4, cr.top + 4, 1);
        await B.mouse("mouseReleased", cr.left + 4, cr.top + 4, 0);
        if (document.activeElement === host) throw new Error("a press away from the handles took the focus");
        // A drag of the first handle, its last point read from the page's
        // own pointer event. Both handles stand at 1000 Hz and 0 dB, where
        // HitTest takes the first band in the list (256-268).
        var last = null;
        function seen(e) { last = [e.clientX, e.clientY]; }
        cv.addEventListener("pointermove", seen);
        var from = center(handles()[0]);
        var to = [cr.left + Math.round(cr.width * 0.3), cr.top + 60];
        await B.mouseDrag([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to]);
        cv.removeEventListener("pointermove", seen);
        if (document.activeElement !== host) throw new Error("a press on a handle left the focus off the curve");
        var wantHz = hzAt(last[0]), wantDb = dbAt(last[1]);
        await bandsAre([[true, "Peaking", wantHz, wantDb, 0.707], dflt], "the first band dragged");
        rec(13210, "a drag from where both handles stand moves the first band, as HitTest takes the first of two at one place, "
            + "and writes the frequency and gain its last place gives, " + wantHz.toFixed(2) + " Hz and "
            + wantDb.toFixed(2) + " dB, as EqCurveControl's HzOf and DbOf work them out, and the press on the handle takes the "
            + "focus where one away from the handles does not. The wheel over it, raised by the script, scales Q by 1.15 and "
            + "back. Read on a fresh connection");
        var at2 = center(handles()[0]);
        function wheel(dy) {
            cv.dispatchEvent(new WheelEvent("wheel", { deltaY: dy, clientX: at2[0], clientY: at2[1], bubbles: true, cancelable: true }));
        }
        var q1 = Math.fround(Math.min(20, Math.max(0.05, Math.fround(0.707) * 1.15)));
        wheel(-100);
        await bandsAre([[true, "Peaking", wantHz, wantDb, q1], dflt], "Q widened by the wheel");
        var q2 = Math.fround(Math.min(20, Math.max(0.05, q1 / 1.15)));
        wheel(100);
        await bandsAre([[true, "Peaking", wantHz, wantDb, q2], dflt], "Q narrowed by the wheel");
        out.notes.push("the wheel gave Q " + q1 + " and then " + q2);

        // -- Remove Band --
        B.step("Remove Band");
        var rm = one(rows()[1], "button.eq-remove", "the second row's Remove Band");
        if (rm.title !== W.remove || rm.getAttribute("aria-label") !== W.remove) throw new Error("Remove Band reads " + rm.title);
        await realClick(rm, "the second row's Remove Band");
        await bandsAre([[true, "Peaking", wantHz, wantDb, q2]], "the second band removed");
        await B.waitFor(function () { return rows().length === 1 && handles().length === 1; }, 3000, "one row and one handle");
        rec(13296, "the second row's Remove Band takes that band out, its row and its handle with it. Read on a fresh connection");

        // -- Import from Clipboard --
        B.step("Import from Clipboard");
        await pasted(PROFILE, W.doImport);
        await statusIs(W.ok.replace("{0}", "3").replace("{1}", "-6.2").replace("{2}", W.clipLabel), "the import's words");
        await bandsAre([[true, "LowShelf", 105, 5.5, 0.7], [true, "Peaking", 1050, -3.5, 1.2], [false, "HighShelf", 10000, 2, 0.7]], "the clipboard's bands");
        await holds(cfgId, ["AudioEqPreampDb", "AudioEqEnabled", "AudioEqBands"], [Math.fround(-6.2), true, "LSC:105:5.5:0.7:1|PK:1050:-3.5:1.2:1|HSC:10000:2:0.7:0"],
            "the clipboard's preamp and bands");
        await B.waitFor(function () { return rows().length === 3 && pBox.value === "-6.2"; }, 3000, "three rows and the preamp's box at -6.2");
        await pasted("   ", W.cancel, true);
        await pasted("Preamp: -6.2 dB\n", W.doImport);
        await statusIs(W.noFilters, "the words for a text without a filter");
        await bandsAre([[true, "LowShelf", 105, 5.5, 0.7], [true, "Peaking", 1050, -3.5, 1.2], [false, "HighShelf", 10000, 2, 0.7]], "the bands kept");
        // The curve becomes peaks that sound like it (EqFit.cs), at most 31.
        // How close they come is for AutoEqProfileTests.
        await pasted(GRAPHIC, W.doImport);
        await B.waitFor(function () { return list(P().EqBands).length > 3 && rows().length === list(P().EqBands).length; }, 6000, "a row for each band of the curve");
        var fitted = bandsOf().split("|"), fit = fitted.length, level = C().AudioEqPreampDb;
        if (fit > 31 || !fitted.every(function (b) { return /^true,Peaking,/.test(b); })) throw new Error("the curve became " + bandsOf());
        await B.waitFor(function () { return handles().length === fit; }, 3000, "a handle for each of the curve's " + fit + " bands");
        var said = new RegExp("^" + W.ok.replace(/[.]/g, "[.]").replace("{0}", String(fit)).replace("{1}", "(-?[0-9.]+)").replace("{2}", W.clipLabel) + "$").exec(P().EqImportStatus);
        if (!said || Math.abs(Number(said[1]) - level) > 0.051) throw new Error("the curve's words read " + P().EqImportStatus + " with a preamp of " + level);
        await statusIs(said[0], "the curve's words");
        await pasted(PROFILE, W.doImport);
        await bandsAre([[true, "LowShelf", 105, 5.5, 0.7], [true, "Peaking", 1050, -3.5, 1.2], [false, "HighShelf", 10000, 2, 0.7]], "the parametric profile once more");
        out.notes.push("the curve became " + fit + " bands with a preamp of " + level);
        rec(13316, "Import from Clipboard opens a window that takes the paste: a parametric profile replaces the bands with "
            + "its three and sets the preamp to -6.2, with the words that say so under the buttons, blank text cannot be "
            + "imported, a text without a filter leaves the bands alone with its own words, and the curve of a graphic "
            + "equalizer becomes peaks, each with its row and its handle. Read on a fresh connection");

        // -- Import from File --
        B.step("Import from File");
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var dt = new DataTransfer(), input = this;
            dt.items.add(new File([FILE_PROFILE], "ParametricEQ.txt", { type: "text/plain" }));
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
        var heardFile = B.asks(["ImportAutoEqFile"]);
        await realClick(fromFileB, "Import from File");
        await statusIs(W.ok.replace("{0}", "2").replace("{1}", "-3.1").replace("{2}", "ParametricEQ.txt"), "the file's words");
        heardFile.stop();
        if (heardFile.got.length !== 1) throw new Error("Import from File sent ImportAutoEqFile " + heardFile.got.length + " times");
        await bandsAre([[true, "Peaking", 31, 4, 0.5], [true, "HighShelf", 8000, -2.5, 0.71]], "the file's bands");
        await holds(cfgId, ["AudioEqPreampDb"], [Math.fround(-3.1)], "the file's preamp");
        HTMLInputElement.prototype.click = ownClick;
        rec(13313, "Import from File posts the file the picker gave to the box and sends ImportAutoEqFile once, which runs "
            + "PadForge's command on it: its two bands replace the three and the preamp goes to -3.1, with words that name the "
            + "file. Read on a fresh connection");

        // -- Clear and the line's reset --
        B.step("Clear and Reset");
        await realClick(buttonBy(W.clear), "Clear");
        await bandsAre([], "Clear");
        await holds(cfgId, ["AudioEqBands", "AudioEqEnabled"], ["", true], "the bands cleared with the EQ on");
        await B.waitFor(function () { return rows().length === 0 && handles().length === 0; }, 3000, "no rows and no handles");
        rec(13319, "Clear takes every band out, the rows and the handles with them, and leaves the EQ on. Read on a fresh connection");
        await realClick(buttonBy(W.add), "Add Band");
        await B.typeThenLeave(pBox, "-4", "Preamp's box");
        await bandsAre([dflt], "a band again");
        await holds(cfgId, ["AudioEqPreampDb"], [-4], "Preamp -4");
        B.click(swReset, "the line's reset");
        await holds(cfgId, ["AudioEqEnabled", "AudioEqPreampDb", "AudioEqBands"], [false, 0, ""], "the line's reset");
        await bandsAre([], "the line's reset cleared the bands");
        await B.waitFor(function () { return !line.hasAttribute("data-on") && line.getAttribute("data-can-open") === "false" && !shown(curve()); }, 3000,
            "the line steel and closed after its reset");
        rec(13191, "the line's reset, from the EQ on with a band and the preamp at -4, turns the EQ off, puts the preamp to 0 "
            + "and clears the bands, and the line goes steel and cannot open. Read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            HTMLInputElement.prototype.click = ownClick;
            if (padId != null && !out.ok && P()) M.invoke(P(), "ResetEqCommand");
            if (line && wasOpen === false && line.boxFold && line.boxFold.expanded) line.boxFold.expand(false);
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j];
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
