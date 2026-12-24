// Clicks the Rumble & Haptics section's Adaptive Triggers group
// (pages/pad-rumble.js, PadPage.xaml 7691-8120) on a box with a DualSense:
// the test one that tools/linux-probe/uhid-persona.c makes,
// run with "pulse 5 128", which pulls its left trigger half way for half a
// second in each second (the trigger's byte follows the report's ID,
// SDL_hidapi_ps5.c 111). The run makes an Xbox controller holding that
// device, as lights-indicators.js does, opens its Rumble & Haptics section
// and reads each write back on a fresh connection. What it checks:
// - The group shows the card's title and both triggers' rows at Off, with
//   their settings and the graphs beside their pickers hidden (PadPage.xaml
//   7884-7886, 8076-8078 and 630-636).
// - A picker's box is 34 tall and 140 to 220 wide, shows the pick's words
//   and the picker's tooltip, and draws the template's chevron (562-627).
// - Its open list: seven cards 146 wide in three columns of equal cells,
//   each its mode's name over its graph, the pick marked, on a popup 4
//   under the box that fades in and fades out (534-561, 571, 612-617).
//   Where the view has no room under the box, the popup opens over it,
//   its bottom 4 under the box's top (wpf Popup.cs 2298, 2343 and
//   2513-2514).
// - The open list's keys move through the grid as WPF's do there, and
//   Escape picks nothing. A list opened again while it fades raises no
//   close, and one left to fade raises one, after its popup is gone.
// - Picking Weapon from its card writes LeftTriggerMode and shows the
//   settings and the graph beside the picker.
// - Strength and both Range ends typed as percents land as bytes
//   (BytePercentConverter.cs): 50 as 128, 25 as 64, Infinity and 1e400
//   as 255 and -Infinity as 0. Text that is no number writes nothing and
//   is not ringed. A Frequency of 300 is ringed and writes nothing, 40
//   writes 40. The Range's upper thumb steps a percent by its keys, a
//   press focuses a thumb with no ring and writes nothing, and Strength's
//   slider writes 30 percent as 76.
// - GameCube fills 0x90, 0xA0 and 0xFF and leaves the mode
//   (DeviceSlotConfig.cs 1710-1726), and the cards' graphs draw the
//   trigger's settings, the picked card's with the trigger's pull.
// - The graph beside the picker marks the trigger's pull
//   (DeviceLeftTrigger, PadViewModel.cs 9209).
// - Each row's reset, the trigger's reset and the card's Reset All
//   (DeviceSlotConfig.cs 1640-1702).
// - The right trigger takes Vibration by the keys and Enter, and its own
//   Frequency and GameCube.
// What reaches the device is read from the test DualSense's own log after
// the run: output report 0x02 carries the right trigger's block at bytes
// 11-21 and the left's at 22-32 (SDL_hidapi_ps5.c 177-178 and 1127-1133
// in the SDL fork at a322fcfced), each block encoded by
// Ds5EffectSynthesizer.cs 1239-1295. The notes give the order of the writes
// for that reading. The controller is deleted at the end, whatever happened
// before. Run it with the settings copied first and put back
// after, and the test DualSense running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, cfgId = null, padId = null, pi = -1;
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    // The modes in the markup's order (PadPage.xaml 7747-7854), with their
    // words.
    var MODES = [["Off", "Off"], ["Feedback", "Feedback"], ["Weapon", "Weapon"], ["Vibration", "Vibration"],
        ["MultiplePositionFeedback", "Multiple-Position Feedback"], ["SlopeFeedback", "Slope Feedback"],
        ["MultiplePositionVibration", "Multiple-Position Vibration"]];
    var MEMBERS = ["TriggerMode", "StartPosition", "EndPosition", "Strength", "Frequency"];
    var DEFAULTS = ["Off", 0, 255, 200, 10];
    var writes = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function C() { return M.byId(cfgId); }
    function P() { return S.padOf(pi); }
    function group() { return document.querySelector('#pad-section-host .rumble-section .bare-group-box[data-name="TabAdaptiveTriggers"]'); }
    function card() { var g = group(); return g && g.querySelector(".adaptive-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function near(a, b, d) { return Math.abs(a - b) <= d; }
    function same(o, props, want) { return !!o && props.every(function (p, i) { return o[p] === want[i]; }); }
    function members(side) { return MEMBERS.map(function (m) { return side + m; }); }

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
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    // A trigger's parts: its row, its picker and box, the graph beside the
    // picker, its reset, GameCube, and its settings' rows.
    function side(i) {
        var c = card();
        var row = c.querySelectorAll(":scope > .setting-row")[i];
        var panel = c.querySelectorAll(":scope > .stack-panel")[i];
        var sel = one(row, 'select[data-ui="ComboBox"]', "the trigger's picker");
        var rows = panel.querySelectorAll(":scope > .setting-row");
        return {
            row: row, panel: panel, picker: sel, box: sel.boxCombo && sel.boxCombo.box,
            beside: one(row, ".at-beside-graph", "the graph beside the picker"),
            reset: one(row, 'button[data-ui="ResetButton"]', "the trigger's reset"),
            gameCube: one(row, 'button[data-dock="right"]', "GameCube"),
            range: rows[0], strength: rows[1], frequency: rows[2]
        };
    }
    function edits(row) { return row.querySelectorAll(".field-value-edit"); }
    function resetOf(row) { return one(row, 'button[data-ui="ResetButton"]', "the row's reset"); }
    function popup() { return document.querySelector(".ui-combo-popup:not(.closing)"); }
    // Notes a move of the left picker's box since its list opened.
    function moved(then) {
        var now = side(0).box.getBoundingClientRect();
        if (!near(now.top, then.top, 0.5) || !near(now.left, then.left, 0.5))
            out.notes.push("the box moved " + (now.top - then.top).toFixed(1) + " down and " + (now.left - then.left).toFixed(1) + " across while its list stood open");
    }
    function anyPopup() { return document.querySelectorAll(".ui-combo-popup").length; }
    function cards(p) { return p ? p.querySelectorAll(".ui-combo-item") : []; }
    function lit(p) {
        var c = cards(p);
        for (var i = 0; i < c.length; i++) if (c[i].classList.contains("highlight")) return i;
        return -1;
    }
    // A graph's shapes, as its plot draws them.
    function shapes(g) {
        return {
            fills: g.querySelectorAll(".at-graph-fill"), clicks: g.querySelectorAll(".at-graph-click"),
            waves: g.querySelectorAll(".at-graph-wave"), live: g.querySelector(".at-graph-live"),
            ticks: g.querySelectorAll(".at-graph-tick").length, track: g.querySelectorAll(".at-graph-track").length,
            w: one(g, ".at-graph-plot", "the graph's plot").getBoundingClientRect().width
        };
    }
    function markerShown(g) { var l = g.querySelector(".at-graph-live"); return !!l && l.getAttribute("display") !== "none"; }
    function markerX(g) { return parseFloat(g.querySelector(".at-graph-live").getAttribute("x1")); }

    async function typed(input, text, what) { await B.typeThenLeave(input, text, what); }
    async function boxReads(input, text, what) {
        await B.waitFor(function () { return input.value === text; }, 3000, what + " to read " + text);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        out.notes.push("connected rows by the test DualSense's names: " + devs.length);
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAdaptiveTriggers === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with adaptive triggers");
        cfgId = pad.DeviceConfig.$id;
        padId = pad.$id;
        out.notes.push("made slot " + pi + ", whose device has adaptive triggers");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        await B.section(pi, "Rumble & Haptics");

        // -- The group at rest --
        B.step("the group");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Adaptive Triggers card");
        // Where the board's pads come back to its own USB host, the made
        // controller's pad arrives within seconds, and its offer would move
        // the page under a list that is open.
        for (var wait = 0; wait < 40 && !shown(document.querySelector(".pad-offer")); wait++) await B.sleep(200);
        var offer = document.querySelector(".pad-offer");
        if (shown(offer)) {
            Array.from(offer.querySelectorAll("button")).filter(function (b) { return b.textContent.trim() === "Not Now"; })[0].click();
            await B.waitFor(function () { return !shown(offer); }, 3000, "the offer of the made controller's own pad to go");
        }
        var title = one(card(), ".card-head .hero-card-title", "the card's title");
        if (title.textContent !== "Adaptive Triggers") throw new Error("the card's title is " + JSON.stringify(title.textContent));
        if (!/^Configure trigger feedback effects on the assigned physical DualSense\./.test(title.title))
            throw new Error("the title's tooltip is not the DualSense's subtitle");
        if (card().querySelectorAll(":scope > .setting-row").length !== 2 || card().querySelectorAll(":scope > .stack-panel").length !== 2)
            throw new Error("the card does not hold two rows, each with its settings");
        await holds(members("Left").concat(members("Right")), DEFAULTS.concat(DEFAULTS), "both triggers' defaults");
        var L = side(0), R = side(1);
        [L, R].forEach(function (t, i) {
            var name = one(t.row, ".dz-label", "the row's name").textContent;
            if (name !== (i ? "Right Trigger" : "Left Trigger")) throw new Error("row " + (i + 1) + " is named " + name);
            if (shown(t.panel)) throw new Error("a trigger's settings show at Off");
            if (shown(t.beside)) throw new Error("the graph beside a picker shows at Off");
        });
        rec(7739, "the group (7691) shows for the test DualSense with the card's title and its DualSense tooltip, and both triggers' rows at Off, "
            + "PadForge's defaults (DeviceSlotConfig.cs 116-206) read on a fresh connection");
        rec(7891, "a trigger's Range, Strength and Frequency rows (7880-7924) and the graph beside its picker (AtModeGraph 630-636) "
            + "are hidden while it is Off");

        // -- The picker's box --
        B.step("the picker's box");
        var box = L.box;
        if (!box) throw new Error("the left picker has no shared box");
        var br = box.getBoundingClientRect();
        if (!near(br.height, 34, 0.6) || br.width < 139.4 || br.width > 220.6)
            throw new Error("the box is " + br.width.toFixed(2) + " by " + br.height.toFixed(2));
        if (B.comboShows(L.picker) !== "Off") throw new Error("the box shows " + B.comboShows(L.picker));
        if (box.title !== "Mode") throw new Error("the box's tooltip is " + JSON.stringify(box.title));
        if (box.getAttribute("aria-label") !== "Left Trigger") throw new Error("the box is named " + box.getAttribute("aria-label"));
        var chev = box.querySelector(".ui-combo-chevron .at-mode-chevron path");
        if (!chev || chev.getAttribute("d") !== "M 1,3 L 5,7 L 9,3") throw new Error("the box draws no template chevron");
        rec(7739, "the left picker's box (7741) is 34 tall and 140 to 220 wide, shows the pick's words, takes the picker's tooltip and name, "
            + "and draws the template's chevron (603-609)");

        // -- The open list --
        B.step("the open list");
        var closes = 0;
        L.picker.addEventListener("dropdownclosed", function () { closes++; });
        // From the view's middle the list has room under the box.
        box.scrollIntoView({ block: "center", inline: "nearest" });
        await B.sleep(150);
        await B.openList(box, "the left picker");
        // The box where the list opened. A WPF Popup is placed as it opens,
        // and again only when its child, placement, offsets or size change
        // (wpf Popup.cs 125-140, 465-478, 585-597 and 1871-1876), never as
        // its target moves, so the list is checked against the box as it
        // stood then. Where the board's pads come back to its own USB host,
        // the made controller's pad arrives while the page is open, and the
        // assignment offer's band (PadPage.xaml 2826-2866) can then grow the
        // header over the box while the list stands open.
        var brOpen = box.getBoundingClientRect();
        var pop = await B.waitFor(popup, 2000, "the left picker's list");
        if (!pop.classList.contains("at-mode-popup") || !pop.classList.contains("ui-combo-fade"))
            throw new Error("the popup is not the template's: " + pop.className);
        if (getComputedStyle(pop).animationName !== "ui-combo-fade-in") throw new Error("the popup opens by " + getComputedStyle(pop).animationName);
        var grid = one(pop, ".ui-combo-list.ui-combo-grid", "the list's grid");
        var c = cards(pop);
        if (c.length !== 7) throw new Error("the list holds " + c.length + " cards");
        await B.waitFor(function () {
            return Array.prototype.every.call(c, function (e) { var s = shapes(e); return s.track === 1 && s.ticks === 9; });
        }, 2000, "each card's graph to draw its track and ticks");
        var rects = Array.prototype.map.call(c, function (e) { return e.getBoundingClientRect(); });
        MODES.forEach(function (m, i) {
            var nm = c[i].querySelector(".at-card-name");
            if (!nm || nm.textContent !== m[1]) throw new Error("card " + (i + 1) + " is named " + (nm && nm.textContent));
            if (!c[i].classList.contains("at-mode-card")) throw new Error("card " + (i + 1) + " is not a mode card");
            if (!c[i].querySelector(".at-card-graph .at-graph-plot")) throw new Error("card " + (i + 1) + " draws no graph");
            if (!near(rects[i].width, 146, 0.6)) throw new Error("card " + (i + 1) + " is " + rects[i].width.toFixed(2) + " wide");
            if (!near(rects[i].height, rects[0].height, 0.6)) throw new Error("the cards are not of one height");
            if (!near(rects[i].left, rects[i % 3].left, 0.6) || !near(rects[i].top, rects[3 * Math.floor(i / 3)].top, 0.6))
                throw new Error("card " + (i + 1) + " is out of its cell");
        });
        if (!near(rects[1].left - rects[0].left, 152, 0.6) || !near(rects[3].top - rects[0].top, rects[0].height + 6, 0.6))
            throw new Error("the cells are " + (rects[1].left - rects[0].left).toFixed(2) + " apart across and " + (rects[3].top - rects[0].top).toFixed(2) + " down");
        // Placement Bottom with VerticalOffset 4 (PadPage.xaml 612-613):
        // the list's top 4 under the box's bottom, moved in from the view's
        // right edge where it would cross it, as a Popup keeps to the
        // screen (controls/controls.js, place). The step "the list over its
        // box" opens it where it has no room under the box.
        var pr = pop.getBoundingClientRect();
        moved(brOpen);
        br = brOpen;
        var wantLeft = br.left + pr.width > innerWidth ? Math.max(0, innerWidth - pr.width) : br.left;
        if (pop.classList.contains("above")) throw new Error("with " + (innerHeight - br.bottom).toFixed(1) + " under the box, the list opened over it");
        if (!near(pr.top - br.bottom, 4, 1) || !near(pr.left, wantLeft, 1))
            throw new Error("the popup stands " + (pr.top - br.bottom).toFixed(2) + " under the box and " + (pr.left - wantLeft).toFixed(2) + " from its place across");
        out.notes.push("the popup opened under the box");
        if (!c[0].classList.contains("selected") || c[0].getAttribute("aria-selected") !== "true") throw new Error("the Off card is not marked as the pick");
        if (lit(pop) !== 0) throw new Error("the list opened with card " + (lit(pop) + 1) + " highlighted");
        if (c[0].querySelectorAll(".at-graph-fill, .at-graph-wave, .at-graph-click").length) throw new Error("the Off card draws an effect");
        if (getComputedStyle(c[0], "::before").content !== "none") throw new Error("the pick carries the stock list's bar");
        out.notes.push("the popup is " + pr.width.toFixed(1) + " by " + pr.height.toFixed(1) + ", each card " + rects[0].width.toFixed(1) + " by " + rects[0].height.toFixed(1));
        rec(7739, "the open list (7747-7854) holds the seven cards in the markup's order, each its mode's name over its graph, 146 wide in three columns "
            + "of equal cells 152 apart, the pick marked with no bar and highlighted, on a popup 4 under the box that fades in "
            + "(AtModeCard 534-561, UniformGrid 571, Popup 612-617)");

        // -- The list's keys --
        B.step("the list's keys");
        var path = [["ArrowRight", 1], ["ArrowDown", 4], ["ArrowDown", 6], ["ArrowRight", 4], ["ArrowUp", 1], ["ArrowRight", 2],
            ["ArrowRight", 2], ["PageDown", 6], ["PageUp", 0], ["End", 6], ["Home", 0], ["ArrowLeft", 0], ["ArrowUp", 0]];
        for (var k = 0; k < path.length; k++) {
            await B.press(box, path[k][0], "the left picker");
            if (lit(popup()) !== path[k][1]) throw new Error(path[k][0] + " (step " + (k + 1) + ") highlighted card " + (lit(popup()) + 1) + ", not " + (path[k][1] + 1));
        }
        await B.press(box, "ArrowRight", "the left picker");
        await B.press(box, "Escape", "the left picker");
        var gone = document.querySelector(".ui-combo-popup.closing");
        if (!gone || getComputedStyle(gone).animationName !== "ui-combo-fade-out") throw new Error("the popup does not fade out");
        if (getComputedStyle(gone).pointerEvents !== "none") throw new Error("the fading popup takes the pointer");
        if (closes !== 0) throw new Error("the close was raised before the popup was gone");
        await B.waitFor(function () { return anyPopup() === 0; }, 1000, "the faded popup to go");
        await B.waitFor(function () { return closes === 1; }, 1000, "one close");
        await B.sleep(300);
        if (C().LeftTriggerMode !== "Off") throw new Error("Escape picked " + C().LeftTriggerMode);
        rec(7739, "the open list's keys move as WPF's do in its UniformGrid: Right, Down, Up and Left to the nearest card that way "
            + "and none past the edge, Page Down and Page Up to the bottom and top card nearest the column, End and Home to the last "
            + "and first, and Escape picks nothing, the popup fading out with no pointer and raising its close once it is gone");

        B.step("a list opened again while it fades");
        await B.openList(box, "the left picker");
        await B.waitFor(popup, 2000, "the left picker's list");
        // Escape and the click that opens the list again in one go, so the
        // click lands inside the fade's 150 however long the page's frames
        // take (openList waits for two).
        box.focus();
        var esc = { key: "Escape", code: "Escape", bubbles: true, cancelable: true, composed: true };
        box.dispatchEvent(new KeyboardEvent("keydown", esc));
        box.dispatchEvent(new KeyboardEvent("keyup", esc));
        if (!document.querySelector(".ui-combo-popup.closing")) throw new Error("Escape left no fading popup");
        B.click(box, "the left picker");
        await B.waitFor(popup, 2000, "the list opened again");
        if (anyPopup() !== 1) throw new Error(anyPopup() + " popups stand after the list opened again");
        await B.sleep(400);
        if (closes !== 1) throw new Error("a list opened again while it faded raised a close");
        await B.press(box, "Escape", "the left picker");
        await B.waitFor(function () { return anyPopup() === 0 && closes === 2; }, 1500, "the close of the list left to fade");
        rec(7739, "a list opened again while its popup (612-617) fades raises no close, and one left to fade raises one once it is gone "
            + "(Popup.cs 344-357 and 1633-1648, ComboBox.cs 306-309)");

        // -- Over the box --
        // Where the view has no room under the box, the list opens over it.
        // WPF moves the target's corners by the offsets before it pairs
        // them (wpf Popup.cs 2298 and 2343), and Bottom's second pair puts
        // the target's top left on the child's bottom left (2513-2514), so
        // the list's bottom stands 4 under the box's top. The popup's child
        // is the template's Border, with no margin (PadPage.xaml 614-616,
        // FlyoutSurface in App.xaml 1575-1580).
        B.step("the list over its box");
        var back = B.toViewBottom(box, "the left picker");
        try {
            await B.sleep(150);
            await B.openList(box, "the left picker");
            brOpen = box.getBoundingClientRect();
            pop = await B.waitFor(popup, 2000, "the left picker's list over its box");
            pr = pop.getBoundingClientRect();
            moved(brOpen);
            br = brOpen;
            var room = innerHeight - br.bottom;
            if (!pop.classList.contains("above")) throw new Error("with " + room.toFixed(1) + " under the box, the list opened under it");
            wantLeft = br.left + pr.width > innerWidth ? Math.max(0, innerWidth - pr.width) : br.left;
            if (!near(pr.bottom - br.top, 4, 1) || !near(pr.left, wantLeft, 1))
                throw new Error("the popup over the box has its bottom " + (pr.bottom - br.top).toFixed(2) + " from the box's top and stands "
                    + (pr.left - wantLeft).toFixed(2) + " from its place across");
            out.notes.push("over the box, with " + room.toFixed(1) + " under it, the popup's bottom stands " + (pr.bottom - br.top).toFixed(2) + " under the box's top");
            await B.press(box, "Escape", "the left picker");
            await B.waitFor(function () { return anyPopup() === 0 && closes === 3; }, 1500, "the close of the list over the box");
        } finally {
            back();
        }
        rec(7739, "where the view has no room under the box, the list opens over it with its bottom 4 under the box's top: the offset moves the "
            + "target's corners before Bottom's second pair puts the target's top left on the popup's bottom left (wpf Popup.cs 2298, 2343 "
            + "and 2513-2514)");

        // -- Weapon from its card --
        B.step("Weapon");
        await B.comboPick(L.picker, function (o) { return o.value === "Weapon"; }, "the left picker");
        await holds(["LeftTriggerMode"], ["Weapon"], "Weapon from its card");
        writes.push("LeftTriggerMode=Weapon");
        await B.waitFor(function () { return shown(L.panel) && shown(L.beside) && B.comboShows(L.picker) === "Weapon"; }, 3000, "the settings and the graph at Weapon");
        if (shown(R.panel) || shown(R.beside)) throw new Error("the right trigger's settings show with the left's mode");
        await B.waitFor(function () { return shapes(L.beside).clicks.length > 0; }, 2000, "the graph beside the picker to draw Weapon");
        var bs = shapes(L.beside);
        if (!near(L.beside.getBoundingClientRect().width, 125, 0.6) || !near(L.beside.getBoundingClientRect().height, 36, 0.6))
            throw new Error("the graph beside the picker is not 125 by 36");
        if (bs.track !== 1 || bs.ticks !== 9 || bs.fills.length !== 1 || bs.clicks.length !== 1)
            throw new Error("the graph at Weapon draws " + bs.track + " tracks, " + bs.ticks + " ticks, " + bs.fills.length + " fills, " + bs.clicks.length + " clicks");
        rec(7739, "the graph beside the picker (7858) shows while the trigger has an effect, 125 by 36, and draws Weapon's fill and click on "
            + "the track and its nine ticks");

        // -- The marker --
        B.step("the trigger's pull");
        var pulled = await B.waitFor(function () {
            var v = P() && P().DeviceLeftTrigger;
            if (!(v > 0.3) || !markerShown(L.beside)) return false;
            return near(markerX(L.beside), v * shapes(L.beside).w, 1.5) && v;
        }, 6000, "the marker at the trigger's pull");
        await B.waitFor(function () {
            var v = P() && P().DeviceLeftTrigger;
            return v === 0 && markerShown(L.beside) && near(markerX(L.beside), 0, 0.5);
        }, 6000, "the marker at rest");
        out.notes.push("the marker followed the pull to " + pulled.toFixed(3) + " and back to 0");
        rec(7739, "the graph beside the picker marks the trigger's pull, read from the test DualSense's pulsing trigger, at its "
            + "share of the plot, and at the left edge at rest (UpdateLiveMarker)");

        // -- Strength --
        B.step("Strength");
        var se = edits(L.strength)[0];
        await typed(se, "50", "Strength");
        await holds(["LeftStrength"], [128], "Strength 50");
        writes.push("LeftStrength=128");
        await boxReads(se, "50", "Strength");
        await typed(se, "abc", "Strength");
        await B.sleep(600);
        if (C().LeftStrength !== 128 || se.value !== "abc" || se.classList.contains("invalid"))
            throw new Error("text that is no number wrote " + C().LeftStrength + ", or the box reads " + se.value + " ringed " + se.classList.contains("invalid"));
        await typed(se, "1e400", "Strength");
        await holds(["LeftStrength"], [255], "Strength 1e400");
        writes.push("LeftStrength=255");
        await boxReads(se, "100", "Strength");
        var slider = one(L.strength, "input.ui-slider", "Strength's slider");
        await B.slide(slider, 30, "Strength's slider");
        await holds(["LeftStrength"], [76], "Strength's slider at 30");
        writes.push("LeftStrength=76");
        await boxReads(se, "30", "Strength");
        rec(7906, "Strength typed in its box (7911) as a percent lands as the byte BytePercentConverter makes: 50 as 128 and 1e400 as 255, shown again "
            + "as 50 and 100, and text that is no number writes nothing and is not ringed (BindingExpression.cs 2129-2131)");
        rec(7906, "Strength's slider (7908) at 30 percent writes 76, a half going to the even byte, and the box reads 30");

        // -- Range --
        B.step("Range");
        var re = edits(L.range);
        if (re.length !== 2) throw new Error("Range holds " + re.length + " boxes");
        if (one(L.range, ".at-range-to", "Range's to").textContent !== "to") throw new Error("Range's joiner is not to");
        if (re[0].getAttribute("aria-label") !== "Range" || re[1].getAttribute("aria-label") !== "Range, to") throw new Error("Range's boxes are misnamed");
        await typed(re[1], "50", "Range's end");
        await holds(["LeftEndPosition"], [128], "Range's end 50");
        writes.push("LeftEndPosition=128");
        await typed(re[0], "25", "Range's start");
        await holds(["LeftStartPosition"], [64], "Range's start 25");
        writes.push("LeftStartPosition=64");
        await typed(re[1], " INFINITY ", "Range's end");
        await holds(["LeftEndPosition"], [255], "Range's end Infinity");
        writes.push("LeftEndPosition=255");
        await boxReads(re[1], "100", "Range's end");
        await typed(re[0], "-infinity", "Range's start");
        await holds(["LeftStartPosition"], [0], "Range's start -Infinity");
        writes.push("LeftStartPosition=0");
        await boxReads(re[0], "0", "Range's start");
        var thumbs = L.range.querySelectorAll(".range-thumb");
        if (thumbs.length !== 2 || thumbs[0].getAttribute("aria-label") !== "Range" || thumbs[1].getAttribute("aria-label") !== "Range, to")
            throw new Error("Range's thumbs are not named Range and Range, to");
        var rs = one(L.range, ".range-slider.at-range", "Range's slider").getBoundingClientRect();
        if (!near(rs.width, 280, 0.6)) throw new Error("Range's slider is " + rs.width.toFixed(2) + " wide");
        await B.press(thumbs[1], "ArrowLeft", "Range's upper thumb");
        await holds(["LeftEndPosition"], [252], "Range's upper thumb a step down");
        writes.push("LeftEndPosition=252");
        await B.waitFor(function () { return thumbs[1].getAttribute("aria-valuenow") === "99" && re[1].value === "99"; }, 3000, "the upper end at 99");
        // A press takes the focus to the thumb, with no ring (wpf Thumb.cs
        // 214-246, KeyboardNavigation.cs 832-899), and one that moves
        // nothing writes nothing. The page is the focused window here
        // (focusPage), so the thumb matches :focus, and the ring, the
        // thumb's ::after under :focus-visible (pad-kit.css), is read as
        // drawn or not.
        re[0].focus();
        await realClick(thumbs[0], "Range's lower thumb");
        await B.waitFor(function () { return document.activeElement === thumbs[0]; }, 2000, "the lower thumb focused by a press");
        if (!thumbs[0].matches(":focus")) throw new Error("the lower thumb, focused by a press, does not match :focus");
        var ring = getComputedStyle(thumbs[0], "::after").content;
        if (thumbs[0].matches(":focus-visible") || (ring && ring !== "none")) throw new Error("a press rings the lower thumb");
        out.notes.push("the pressed thumb matches :focus, and its ring's content is " + ring);
        await B.sleep(600);
        await holds(["LeftStartPosition", "LeftEndPosition"], [0, 252], "a press that moves nothing");
        rec(7891, "Range's start typed in its box (7898) as 25 lands as 64 and -infinity as 0");
        rec(7891, "Range's end typed in its box (7901) as 50 lands as 128 and \" INFINITY \" as 255, shown again as 100");
        rec(7891, "Range's slider (7893) is 280 wide, its thumbs are named Range and \"Range, to\", the upper one's Left key writes 99 percent "
            + "as 252, and a press focuses a thumb (it matches :focus) with no ring and writes nothing (Thumb.cs 214-246)");

        // -- Frequency --
        B.step("Frequency");
        var fe = edits(L.frequency)[0];
        await typed(fe, "300", "Frequency");
        await B.sleep(600);
        if (C().LeftFrequency !== 10 || !fe.classList.contains("invalid")) throw new Error("a Frequency of 300 wrote, or was not ringed");
        await typed(fe, "40", "Frequency");
        await holds(["LeftFrequency"], [40], "Frequency 40");
        writes.push("LeftFrequency=40");
        if (fe.classList.contains("invalid")) throw new Error("Frequency stays ringed after 40");
        if (L.frequency.querySelector(".dz-percent, .unit")) throw new Error("Frequency carries a unit");
        rec(7916, "Frequency's box (7921) takes the byte as it is: 300 is ringed and writes nothing, and 40 writes 40");

        // -- GameCube and the cards' graphs --
        B.step("GameCube");
        await realClick(L.gameCube, "GameCube");
        await holds(["LeftTriggerMode", "LeftStartPosition", "LeftEndPosition", "LeftStrength"], ["Weapon", 144, 160, 255], "GameCube");
        writes.push("GameCube: 144, 160, 255");
        await boxReads(re[0], "56", "Range's start");
        await boxReads(re[1], "63", "Range's end");
        if (L.gameCube.textContent !== "GameCube" || L.gameCube.getAttribute("aria-label") !== "GameCube, Left Trigger")
            throw new Error("GameCube's words or name are not the markup's");
        await B.openList(L.box, "the left picker");
        pop = await B.waitFor(popup, 2000, "the left picker's list");
        c = cards(pop);
        // The cards' graphs draw once the list has its size, a frame after
        // it opens.
        await B.waitFor(function () { return shapes(c[1]).fills.length > 0 && shapes(c[2]).clicks.length > 0; }, 2000, "the cards' graphs");
        var fb = shapes(c[1]), wp = shapes(c[2]);
        var fbx = fb.fills.length ? parseFloat(fb.fills[0].getAttribute("x")) : NaN;
        if (fb.fills.length !== 1 || !near(fbx, 144 / 255 * fb.w, 0.5))
            throw new Error("the Feedback card draws " + fb.fills.length + " fills, the first at " + fbx + " on a plot " + fb.w + " wide");
        var wpx = wp.clicks.length ? parseFloat(wp.clicks[0].getAttribute("x1")) : NaN;
        if (wp.fills.length !== 1 || wp.clicks.length !== 1 || !near(wpx, 160 / 255 * wp.w, 0.5))
            throw new Error("the Weapon card draws " + wp.fills.length + " fills and " + wp.clicks.length + " clicks, the click at " + wpx + " on a plot " + wp.w + " wide");
        if (!c[2].classList.contains("selected") || !markerShown(c[2].querySelector(".at-card-graph"))) throw new Error("the picked Weapon card does not mark the pull");
        if (markerShown(c[1].querySelector(".at-card-graph"))) throw new Error("a card not picked marks the pull");
        await B.press(L.box, "Escape", "the left picker");
        await B.waitFor(function () { return anyPopup() === 0; }, 1000, "the list to close");
        rec(7739, "GameCube (7872) fills Range and Strength with 0x90, 0xA0 and 0xFF and leaves Weapon, the boxes reading 56 and 63, and "
            + "is named for its trigger");
        rec(7739, "the cards' graphs (7753 and the like) draw the trigger's own settings, Feedback's fill from its start and Weapon's click at its end, "
            + "and only the picked card marks the trigger's pull");

        // -- The rows' resets --
        B.step("the rows' resets");
        B.click(resetOf(L.range), "Range's reset");
        await holds(["LeftStartPosition", "LeftEndPosition"], [0, 255], "Range's reset");
        writes.push("Range reset: 0, 255");
        B.click(resetOf(L.strength), "Strength's reset");
        await holds(["LeftStrength"], [200], "Strength's reset");
        writes.push("Strength reset: 200");
        B.click(resetOf(L.frequency), "Frequency's reset");
        await holds(["LeftFrequency"], [10], "Frequency's reset");
        writes.push("Frequency reset: 10");
        B.click(L.reset, "the left trigger's reset");
        await holds(members("Left"), DEFAULTS, "the left trigger's reset");
        writes.push("LeftTriggerMode=Off (reset)");
        await B.waitFor(function () { return !shown(L.panel) && !shown(L.beside) && B.comboShows(L.picker) === "Off"; }, 3000, "the settings to hide at Off");
        rec(7891, "Range's reset (7903) sets 0 and 255");
        rec(7906, "Strength's reset (7913) sets 200");
        rec(7916, "Frequency's reset (7922) sets 10");
        rec(7739, "the trigger's reset (7866) sets Off and every default, and its settings hide");

        // -- The right trigger by the keys --
        B.step("the right trigger");
        await B.openList(R.box, "the right picker");
        await B.waitFor(popup, 2000, "the right picker's list");
        await B.press(R.box, "ArrowDown", "the right picker");
        if (lit(popup()) !== 3) throw new Error("Down from Off highlighted card " + (lit(popup()) + 1));
        await B.press(R.box, "Enter", "the right picker");
        await holds(["RightTriggerMode", "LeftTriggerMode"], ["Vibration", "Off"], "Vibration by the keys");
        writes.push("RightTriggerMode=Vibration");
        await B.waitFor(function () { return shown(R.panel) && shown(R.beside) && !shown(L.panel); }, 3000, "the right trigger's settings");
        await B.waitFor(function () { return shapes(R.beside).waves.length > 0; }, 2000, "the right graph to draw Vibration");
        var rbs = shapes(R.beside);
        if (rbs.waves.length !== 1) throw new Error("the graph at Vibration draws " + rbs.waves.length + " waves");
        await typed(edits(R.frequency)[0], "40", "the right Frequency");
        await holds(["RightFrequency", "LeftFrequency"], [40, 10], "the right Frequency 40");
        writes.push("RightFrequency=40");
        await realClick(R.gameCube, "the right GameCube");
        await holds(["RightStartPosition", "RightEndPosition", "RightStrength", "LeftStartPosition"], [144, 160, 255, 0], "the right GameCube");
        writes.push("right GameCube: 144, 160, 255");
        rec(7931, "the right picker (7933) takes Vibration by Down and Enter, its settings show alone, and its graph draws the wave");
        rec(8108, "the right Frequency's box (8113) writes its own trigger's byte");
        rec(7931, "the right GameCube (8064) fills the right trigger alone");

        // -- Reset All --
        B.step("Reset All");
        await B.comboPick(L.picker, function (o) { return o.value === "SlopeFeedback"; }, "the left picker");
        await holds(["LeftTriggerMode"], ["SlopeFeedback"], "Slope Feedback");
        writes.push("LeftTriggerMode=SlopeFeedback");
        await realClick(one(card(), '.card-head button[data-ui="ResetAllButton"]', "the card's Reset All"), "the card's Reset All");
        await holds(members("Left").concat(members("Right")), DEFAULTS.concat(DEFAULTS), "the card's Reset All");
        writes.push("Reset All: both Off");
        await B.waitFor(function () { return !shown(L.panel) && !shown(R.panel) && !shown(L.beside) && !shown(R.beside); }, 3000, "both triggers' settings to hide");
        rec(7723, "the card's Reset All, from Slope Feedback on the left and Vibration with GameCube on the right, sets both triggers' "
            + "defaults");
        out.notes.push("writes in order: " + writes.join(", "));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
        if (writes.length) out.notes.push("writes in order: " + writes.join(", "));
    } finally {
        try {
            var open = document.querySelector(".ui-combo-popup");
            if (open && document.activeElement && document.activeElement.classList && document.activeElement.classList.contains("ui-combo"))
                await B.press(document.activeElement, "Escape", "the open list");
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
