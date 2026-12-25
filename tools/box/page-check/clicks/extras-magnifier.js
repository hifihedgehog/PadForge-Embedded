// Checks the Magnifier's tile and page (Views/ExtrasPage.xaml, MagnifierTile
// and MagnifierPage) through the page, on a box whose magnifier is off at its
// defaults. The magnifier enlarges a PC's picture on the box's own display,
// and its settings need neither, so any box will do. The run makes a
// controller driven by PadForge's Test Controller, for the macro and for
// Home's tile, and deletes it at the end.
//
// - The tile under On Screen: its words, its switch and its foot. Its face
//   opens the page, and the crumb goes back.
// - The head's switch with its state and its reset, and the status card.
// - What It Shows: the mode, what it centers on with the line on the pointer,
//   and the zoom, slid, typed and held to PadForge's limits.
// - The lens: its shape, size and border, and the border's color by the
//   picker and as RRGGBB. The spotlight: its circle and its shade.
// - Every reset, and Reset All.
// - Home's tile while the magnifier is on.
// - The two macro steps: Toggle Magnifier turns the switch over, and
//   Magnifier (While Held) has the magnifier run with the switch off, for as
//   long as the macro holds.
//
// A record names a line of ExtrasPage.xaml. The script puts every setting
// back.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    // PadForge's words (Strings.resx).
    var W = {
        on: "On", off: "Off", running: "Running", stopped: "Stopped", group: "On Screen", name: "Magnifier",
        line: "A zoom lens, a full-screen zoom or a spotlight.", show: "Show Magnifier", main: "What It Shows",
        about: "A lens like a sniper scope, the whole display zoomed in, or a spotlight that darkens the rest.",
        mode: "Mode", modes: ["Lens", "Full Screen", "Spotlight"],
        follow: "Center On", follows: ["Display Center", "Pointer", "Crosshair"],
        hint: "Crosshair means the first crosshair that is on, offset included.",
        zoom: "Zoom", shape: "Shape", shapes: ["Circle", "Rectangle"], size: "Size", width: "Width", height: "Height",
        border: "Border", borderWidth: "Border Width", borderColor: "Border Color", circle: "Circle Size", dark: "Darkness"
    };
    // The box's own words.
    var POINTER = "This device does not know where the PC\u2019s pointer is, so Pointer is the display\u2019s center.";
    var FOOTER = "The magnifier shows over a PC\u2019s picture on this device\u2019s own display. A macro can show or hide it, or " +
        "show it only while held.";
    var WAITS = "Shows once a PC\u2019s picture is on this device\u2019s own display.";
    // MagnifierData's defaults.
    var DEFAULTS = {
        Enabled: false, ModeIndex: 0, FollowIndex: 0, ZoomPercent: 200, LensShapeIndex: 0, LensWidth: 400, LensHeight: 400,
        Border: true, BorderHex: "#FFFFFF", BorderThickness: 4, SpotlightSize: 400, SpotlightDimPercent: 60
    };
    var made = null, macro = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function mag() { return e() && e().Magnifier; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="Magnifier"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="Magnifier"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function rowOf(words) {
        return qa(".setting-row", page()).filter(function (r) { return shows(r) && q(".ex-label", r).textContent === words; })[0];
    }
    function card(words) {
        return qa(".ex-extra-card", page()).filter(function (c) { return q(".ex-card-title", c).textContent === words; })[0];
    }
    function resetOf(words) { return q('button[data-setting-label="' + words + '"]', rowOf(words)); }
    // Has the page hear that a PC is on the box's display, or that none is, as
    // the box says it.
    function pcOnDisplay(is) { M.receive({ op: "change", id: M.root().RemotePlay.$id, prop: "ShowsPc", value: is }); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The box's own value, on a connection of its own. The page holds a value
    // it wrote before the box has it, so a connection opened that soon can
    // read the one before, and it is asked again.
    async function holds(prop, value, what) {
        await B.waitFor(function () { return mag()[prop] === value; }, 8000, what);
        for (var tries = 0; tries < 5; tries++) {
            var f = await B.fresh();
            // The box's answer to the write is on its way to the page still,
            // and a text typed before it comes is replaced by it.
            await B.sleep(200);
            if (f.get(mag().$id, prop) === value) return;
        }
        throw new Error("a fresh connection reads another " + prop + " after " + what);
    }
    async function resets(words, prop) {
        await realClick(resetOf(words), words + "'s reset");
        await holds(prop, DEFAULTS[prop], words + "'s reset");
    }
    async function pick(words, names, prop, i) {
        await B.comboPick(q("select", rowOf(words)), function (o) { return o.textContent === names[i]; }, words);
        await holds(prop, i, words + " to read " + names[i]);
    }
    // A slider's row: slid, typed, typed past both ends, and its reset.
    async function number(words, prop, slid, typed, low, high, unit) {
        B.step(words);
        var row = rowOf(words);
        check(q(".dz-percent", row).textContent === unit, words + "'s unit differs");
        check(Math.round(q(".ui-slider", row).getBoundingClientRect().width) === 240, words + "'s slider is not 240 wide");
        await B.slide(q(".ui-slider", row), slid, words);
        await holds(prop, slid, words + " slid to " + slid);
        var box = q(".ex-mg-edit", row);
        await B.waitFor(function () { return box.value === String(slid); }, 3000, words + "'s number beside the slider");
        await B.typeThenLeave(box, String(typed), words + "'s box");
        await holds(prop, typed, words + " typed as " + typed);
        check(+q(".ui-slider", row).max === high && +q(".ui-slider", row).min === low, words + "'s slider has other ends");
        await B.typeThenLeave(box, String(high + 1000), words + "'s box");
        await holds(prop, high, words + " typed past its most");
        await B.typeThenLeave(box, "1", words + "'s box");
        await holds(prop, low, words + " typed under its least");
        await B.waitFor(function () { return box.value === String(low); }, 3000, words + "'s box to show its least");
        await resets(words, prop);
    }

    try {
        check(B && M, "the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return e() && mag() && mag().$id !== undefined && tile(); }, 20000, "the box's magnifier and the tile");
        Object.keys(DEFAULTS).forEach(function (p) { check(mag()[p] === DEFAULTS[p], "the run starts with " + p + " at its default, not " + mag()[p]); });

        // -- The tile --
        B.step("the tile");
        var t = tile(), group = t.closest(".ex-tiles").previousElementSibling;
        check(group && group.textContent === W.group, "the tile's group title differs from PadForge's");
        check(q(".ex-tile-title", t).textContent === W.name && q(".ex-tile-line", t).textContent === W.line, "the tile's words differ");
        check(q(".ex-state", t).textContent === W.off && !!q(".ex-square svg", t), "the tile's foot does not say Off, or it has no picture");
        var onTile = q('input[aria-label="' + W.show + '"]', t).closest("label");
        await realClick(onTile, "the tile's switch");
        await holds("Enabled", true, "the tile's switch");
        await B.waitFor(function () { return str(mag().Status) === W.running && q(".ex-status", t).textContent === WAITS; }, 8000, "the tile to say what the magnifier waits for");
        pcOnDisplay(true);
        check(q(".ex-status", t).textContent === W.running, "with a PC on the display the tile does not say that the magnifier runs");
        pcOnDisplay(false);
        await realClick(onTile, "the tile's switch");
        await holds("Enabled", false, "the tile's switch");
        out.records.push({ line: 508, check: "the tile under On Screen shows PadForge's words, and its switch pressed with the mouse turns the magnifier on, when its foot says that it shows over a PC's picture, or, with a PC on the display, the magnifier's own status, and off, each read on a fresh connection" });
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "the Magnifier's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "the Magnifier's page again");
        out.records.push({ line: 2891, check: "the tile's face opens the Magnifier's page, and the crumb pressed with the mouse shows the catalog again" });

        // -- The head and the status --
        B.step("the head");
        check(q(".ex-title", page()).textContent === W.name && q(".ex-line", page()).textContent === W.about, "the head's words differ");
        check(q(".ex-note", page()).textContent === FOOTER, "the note differs from the box's words");
        var head = q(".ex-page-switch", page()), state = q(".ex-sw-state", head), status = q(".ex-status-card .ex-status-text", page());
        check(state.textContent === W.off && status.textContent === W.stopped, "the switch does not say Off, or the status is not Stopped");
        await realClick(q("label", head), "the page's switch");
        await holds("Enabled", true, "the page's switch");
        await B.waitFor(function () { return state.textContent === W.on && status.textContent === WAITS && !q(".ex-status-card .flame", page()).classList.contains("lit"); }, 8000, "the status card to say what the magnifier waits for");
        pcOnDisplay(true);
        check(status.textContent === W.running && q(".ex-status-card .flame", page()).classList.contains("lit"), "with a PC on the display the status card does not say Running with its flame lit");
        pcOnDisplay(false);
        await realClick(q(".quiet-reset", head), "the switch's reset");
        await holds("Enabled", false, "the switch's reset");
        await B.waitFor(function () { return state.textContent === W.off && status.textContent === W.stopped; }, 8000, "the status card to say Stopped");
        out.records.push({ line: 2911, check: "the page's switch shows On or Off and, pressed with the mouse, turns the magnifier on, the status card names what it waits for until a PC is on the display and then reads Running with its flame lit, and the switch's reset turns it off" });

        // -- What It Shows --
        B.step("What It Shows");
        check(q(".ex-mg-note", card(W.main)).textContent === W.hint && !shows(q(".ex-mg-pointer", page())), "the notes under Center On differ");
        for (var f = 2; f >= 0; f--) {
            await pick(W.follow, W.follows, "FollowIndex", f);
            check(shows(q(".ex-mg-pointer", page())) === (f === 1), "the line on the pointer does not follow the pick of " + W.follows[f]);
        }
        check(q(".ex-mg-pointer", page()).textContent === POINTER, "the line on the pointer differs");
        await pick(W.follow, W.follows, "FollowIndex", 2);
        await resets(W.follow, "FollowIndex");
        out.records.push({ line: 2959, check: "Center On picked from its list sets each of its three choices, read on a fresh connection, a line says what Pointer is while it is picked, and its reset goes back to Display Center" });
        await number(W.zoom, "ZoomPercent", 400, 137, 125, 1600, "%");
        out.records.push({ line: 2977, check: "Zoom slid and typed sets the zoom, a number past 125 or 1600 is held there, and its reset goes back to 200" });

        // -- The lens --
        B.step("the lens");
        check(shows(card("Lens")) && !shows(card("Spotlight")), "with the lens chosen another card shows");
        await number(W.size, "LensWidth", 600, 333, 80, 2000, "px");
        check(mag().LensHeight === mag().LensWidth, "a circle's height is not its width");
        await pick(W.shape, W.shapes, "LensShapeIndex", 1);
        check(!rowOf(W.size) && !!rowOf(W.width) && !!rowOf(W.height), "a rectangle does not show Width and Height");
        await number(W.width, "LensWidth", 700, 555, 80, 2000, "px");
        await number(W.height, "LensHeight", 300, 222, 80, 2000, "px");
        await resets(W.shape, "LensShapeIndex");
        check(!!rowOf(W.size) && !rowOf(W.width) && !rowOf(W.height), "a circle does not show its one Size");
        out.records.push({ line: 3000, check: "Shape, Size, Width and Height set the lens, each read on a fresh connection, held to 80 and 2000, and their resets go back" });
        await number(W.borderWidth, "BorderThickness", 7, 5, 1, 20, "px");
        B.step("the border's color");
        var color = rowOf(W.borderColor), swatch = q(".ex-mg-swatch", color), picker = q(".ex-mg-picker", page());
        check(!shows(picker) && q(".ex-mg-chip", color).style.backgroundColor === "rgb(255, 255, 255)", "the picker shows before the button is pressed, or the button has another color");
        await realClick(swatch, "the color's button");
        await B.waitFor(function () { return shows(picker) && swatch.getAttribute("aria-pressed") === "true"; }, 3000, "the picker");
        var was = mag().BorderHex, area = picker.getBoundingClientRect();
        await B.mouseDrag([[area.left + area.width * 0.3, area.top + area.height * 0.3], [area.left + area.width * 0.4, area.top + area.height * 0.5]]);
        await B.waitFor(function () { return mag().BorderHex !== was; }, 5000, "the picker to change the color");
        var hex = q(".ex-mg-hex", color);
        await B.waitFor(function () { return hex.value === mag().BorderHex; }, 3000, "the color's text to follow the picker");
        await B.typeThenLeave(hex, "#12AB9F", "the color's box");
        await holds("BorderHex", "#12AB9F", "the color typed");
        await B.waitFor(function () { return q(".ex-mg-chip", color).style.backgroundColor === "rgb(18, 171, 159)"; }, 3000, "the button to take the color");
        await B.typeThenLeave(hex, "no color", "the color's box");
        await B.waitFor(function () { return hex.value === "#12AB9F"; }, 5000, "the box to show the color again after words that are none");
        await resets(W.borderColor, "BorderHex");
        await realClick(swatch, "the color's button");
        await B.waitFor(function () { return !shows(picker); }, 3000, "the picker to go");
        out.records.push({ line: 3049, check: "the color's button shows and hides the picker, the picker dragged with the mouse and a color typed as RRGGBB set the border's color, words that are no color change nothing, and its reset goes back" });
        await realClick(q("label", rowOf(W.border)), "Border");
        await holds("Border", false, "Border's switch");
        await B.waitFor(function () { return q(".ui-slider", rowOf(W.borderWidth)).disabled && swatch.disabled && hex.disabled && resetOf(W.borderColor).disabled; }, 3000, "the border's rows to rest");
        await resets(W.border, "Border");
        await B.waitFor(function () { return !q(".ui-slider", rowOf(W.borderWidth)).disabled && !swatch.disabled; }, 3000, "the border's rows to wake");
        out.records.push({ line: 3028, check: "Border turned off rests its width and its color, and its reset turns it on" });

        // -- Full Screen and Spotlight --
        await pick(W.mode, W.modes, "ModeIndex", 1);
        check(!shows(card("Lens")) && !shows(card("Spotlight")) && !!rowOf(W.zoom), "Full Screen shows a card of its own, or no zoom");
        await pick(W.mode, W.modes, "ModeIndex", 2);
        check(!shows(card("Lens")) && shows(card("Spotlight")) && !rowOf(W.zoom), "Spotlight does not show its card alone, without a zoom");
        await number(W.circle, "SpotlightSize", 900, 444, 40, 2000, "px");
        await number(W.dark, "SpotlightDimPercent", 40, 33, 10, 95, "%");
        out.records.push({ line: 3076, check: "Circle Size and Darkness set the spotlight, read on a fresh connection, held to 40 and 2000 and to 10 and 95 percent, and their resets go back" });
        await resets(W.mode, "ModeIndex");
        out.records.push({ line: 2939, check: "Mode picked from its list shows the card of that mode, Full Screen with none and Spotlight with no zoom, and its reset goes back to Lens" });

        // -- Home --
        B.step("Home's tile");
        await realClick(q("label", q(".ex-page-switch", page())), "the page's switch");
        await holds("Enabled", true, "the page's switch");
        location.hash = "#/home";
        check(!(M.root().Pads || []).length && e().EnablePlugins === false, "the box has no controller and Plugins is off");
        M.set(e(), "EnablePlugins", true);
        M.set(e(), "TestControllerOn", true);
        var device = await B.waitFor(function () {
            return (M.root().Devices.Devices || []).filter(function (r) { return r.IsOnline === true && r.DeviceName === "Test Controller"; })[0];
        }, 10000, "the Test Controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(device.InstanceGuid) });
        made = await B.waitFor(function () { var p = (M.root().Pads || [])[0]; return p && { index: p.PadIndex }; }, 15000, "a controller, which Home's extras and the macro need");
        var homeTile = function () { return qa('#page-home .home-extra-tile[data-key="Magnifier"]').filter(shows)[0]; };
        await B.waitFor(function () { var h = homeTile(), said = h && q(".home-extra-status", h); return said && said.textContent === WAITS; }, 15000, "the Magnifier's tile on Home, which says what it waits for");
        pcOnDisplay(true);
        await B.waitFor(function () { return q(".home-extra-status", homeTile()).textContent === W.running; }, 5000, "Running on Home with a PC on the display");
        pcOnDisplay(false);
        await realClick(q(".home-extra-open", homeTile()), "the Magnifier's tile on Home");
        await B.waitFor(function () { return shows(page()); }, 8000, "the Magnifier's page from Home");
        out.records.push({ file: "Views/HomePage.xaml", line: 1531, check: "while the magnifier is on, Home's Extras in Use has its tile with its status, and a press on it with the mouse opens the Magnifier's page" });

        // -- Reset All --
        B.step("Reset All");
        ["ModeIndex", "FollowIndex"].forEach(function (p) { M.set(mag(), p, 1); });
        [["ZoomPercent", 800], ["LensWidth", 900], ["BorderThickness", 9], ["SpotlightSize", 700], ["SpotlightDimPercent", 20], ["BorderHex", "#000000"], ["Border", false]].forEach(function (p) { M.set(mag(), p[0], p[1]); });
        await B.waitFor(function () { return mag().ZoomPercent === 800 && mag().Border === false; }, 8000, "the settings changed");
        var all = q(".reset-all", card(W.main));
        check(all.textContent === "Reset All" && all.title === "Reset Magnifier", "Reset All or its tooltip differs");
        await realClick(all, "Reset All");
        await B.waitFor(function () { return Object.keys(DEFAULTS).every(function (p) { return mag()[p] === DEFAULTS[p]; }); }, 8000, "every setting back at its default");
        out.records.push({ line: 2929, check: "Reset All, with Reset Magnifier as its tooltip, puts every setting of the page back to its default, the switch too" });

        // -- The macro steps --
        B.step("the macro steps");
        var types = (M.root().MacroTypeCatalog.Choices || []).map(function (c) { return c.Type; });
        check(types.indexOf("ToggleMagnifier") >= 0 && types.indexOf("MagnifierWhileHeld") >= 0, "the list of macro steps lacks the magnifier's two");
        var pad = (M.root().Pads || [])[0], had = (pad.Macros || []).length;
        M.invoke(pad, "AddMacroCommand");
        macro = await B.waitFor(function () { var l = M.byId(pad.$id).Macros || []; return l.length === had + 1 && l[had]; }, 8000, "a macro");
        M.invoke(macro, "AddActionCommand");
        var step = await B.waitFor(function () { return (M.byId(macro.$id).Actions || [])[0]; }, 8000, "a step");
        async function set(obj, prop, value) {
            M.set(obj, prop, value);
            await B.waitFor(function () { return M.byId(obj.$id)[prop] === value; }, 5000, prop + " to read " + value);
        }
        await set(step, "Type", "MagnifierWhileHeld");
        await set(macro, "TriggerMode", "Always");
        await B.waitFor(function () { return mag().IsRunning === true && mag().Enabled === false; }, 8000, "Magnifier (While Held) to have the magnifier run with its switch off");
        await set(macro, "TriggerExpression", "0");
        await set(macro, "TriggerMode", "CustomExpression");
        await B.waitFor(function () { return mag().IsRunning === false; }, 8000, "the magnifier to go as the hold ends");
        await set(step, "Type", "ToggleMagnifier");
        for (var turn = 0; turn < 2; turn++) {
            await B.sleep(300);
            await set(macro, "TriggerExpression", "1");
            await holds("Enabled", turn === 0, "Toggle Magnifier");
            await set(macro, "TriggerExpression", "0");
        }
        out.notes.push("a macro that holds Magnifier (While Held) has the magnifier run with the page's switch off, and it stops as the hold ends. A macro that fires Toggle Magnifier turns the switch on, and fired again off");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        try {
            if (made) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made.index });
            if (mag() && mag().$id !== undefined) M.invoke(mag(), "ResetAllCommand");
            if (made) ["TestControllerOn", "EnablePlugins"].forEach(function (p) { M.set(e(), p, false); });
            await B.sleep(500);
        } catch (e2) { }
    }
    return out;
})()
