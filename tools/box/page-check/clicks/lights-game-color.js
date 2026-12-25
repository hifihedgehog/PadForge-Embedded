// Checks Keep the Game's Color in the Lighting card (pages/pad-lights.js,
// holdRow, PadPage.xaml 11928-11953 at 0625499b4) on a box with a DualSense: the test one
// that tools/linux-probe/uhid-persona.c makes. The run makes an Xbox
// controller holding that device, whose games color no DualSense, so the row
// is not there. As a PlayStation controller with a DualSense's profile it
// shows the row (GameColorHold.cs 73-75), in Player Number with Input Reactive
// off alone, where a game's color stays (65-66). The line under it, which says
// that a game takes over, comes and goes with it.
//
// Its list has PadForge's times but Until the Game Closes, which needs a view
// of the game's PC (model/PageRoot.cs, GameColorHoldRoot). A pick writes the
// seconds and the reset puts 15 back, each read on a fresh connection. A
// device that holds Until the Game Closes, as one in settings brought from a
// PC does, shows it without listing it, and loses it with the reset. The
// controller is deleted at the end, whatever happened before. The notes name
// no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, asked = false, slot = null, cfgId = null;
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    var LABEL = "Keep the Game" + String.fromCharCode(0x2019) + "s Color"; // Strings.resx 2128
    var STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600], CLOSES = -1;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function C() { return M.byId(cfgId); }
    function card() { return document.querySelector("#pad-section-host .lights-section .lighting-card"); }
    function picker() { return card() && card().querySelector('select[aria-label="' + LABEL + '"]'); }
    function row() { var p = picker(); return p && p.closest(".setting-row"); }
    function selectWith(value) {
        return Array.prototype.filter.call(card() ? card().querySelectorAll('select[data-ui="ComboBox"]') : [], function (s) {
            return Array.prototype.some.call(s.options, function (o) { return o.value === value; });
        })[0] || null;
    }
    function caps() { var p = S.padOf(slot); return p && p.SelectedDeviceCaps; }

    async function holds(prop, want, when) {
        await B.waitFor(function () { return C() && C()[prop] === want; }, 8000, prop + " " + want + " " + when);
        var f = await B.fresh(), got = f.get(cfgId, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + got + " " + when + ", not " + want);
    }
    function line() { return card() && card().querySelector(".lightbar-games-line"); }
    async function rowShows(want, when) {
        await B.waitFor(function () { return shown(row()) === want && shown(line()) === want; }, 8000,
            "the row and the line on games to " + (want ? "show" : "hide") + " " + when);
    }
    // The list's items, in its order, are the box's words for these times.
    function lists(want, when) {
        var all = list(M.root().GameColorHold.AllChoices);
        var got = Array.prototype.filter.call(picker().options, function (o) { return !o.hidden; }).map(function (o) {
            var c = all.filter(function (x) { return x.Label === o.textContent; })[0];
            return c ? c.Seconds : null;
        });
        if (JSON.stringify(got) !== JSON.stringify(want)) throw new Error("the list has the times " + got.join(", ") + " " + when + ", not " + want.join(", "));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices) && r.GameColorHold;
        }, 20000, "the graph's controllers, devices and times");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var rows = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        if (rows.length !== 1) throw new Error(rows.length + " connected rows carry the test DualSense's names, not 1");

        B.step("an Xbox controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows[0].InstanceGuid) });
        asked = true;
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        slot = S.navItems()[0].PadIndex;
        await B.waitFor(function () { return caps() && caps().hasLightbar === true; }, 15000, "the controller's device with a lightbar");
        location.hash = "#/pad/" + (slot + 1);
        await B.section(slot, "Lights & Sound");
        await B.ownOffer();
        await B.waitFor(function () { return shown(card()) && selectWith("Static"); }, 10000, "the Lighting card");
        if (caps().gameColorHold !== false || row() || line()) throw new Error("an Xbox controller shows the row or the line on games, whose games color no DualSense");

        B.step("a DualSense");
        M.invoke(M.root(), "ChangeSlotType", { PadIndex: slot, Type: "PlayStation" });
        await B.waitFor(function () { return S.padOf(slot).ProfileId && caps() && caps().gameColorHold === true; }, 20000, "a PlayStation controller whose games color the device");
        cfgId = S.padOf(slot).DeviceConfig.$id;
        if (C().LightbarMode !== "PlayerNumber") {
            M.set(C(), "LightbarMode", "PlayerNumber");
            await holds("LightbarMode", "PlayerNumber", "at the start");
        }
        await rowShows(true, "for a DualSense in Player Number");
        await holds("GameColorHoldSeconds", 15, "at the start");
        lists(STEPS, "at the start");

        B.step("a pick and the reset");
        var words = list(M.root().GameColorHold.Choices).filter(function (c) { return c.Seconds === 120; })[0].Label;
        await B.comboPick(picker(), function (o) { return o.textContent === words; }, "the times");
        await holds("GameColorHoldSeconds", 120, "after the pick");
        if (B.comboShows(picker()) !== words) throw new Error("the row shows " + B.comboShows(picker()) + " after the pick");
        B.click(row().querySelector(".quiet-reset"), "the row's reset");
        await holds("GameColorHoldSeconds", 15, "after the reset");
        out.records.push({ line: 11939, check: "Keep the Game's Color lists 13 times, 1 second to an hour, a pick writes its seconds and the reset puts 15 back, each read on a fresh connection. An Xbox controller with the same device has no such row" });

        // Hidden in another mode, and with Input Reactive on.
        B.step("the row's own condition");
        await B.comboPick(selectWith("Static"), function (o) { return o.value === "Static"; }, "the mode picker");
        await rowShows(false, "in Static");
        await B.comboPick(selectWith("Static"), function (o) { return o.value === "PlayerNumber"; }, "the mode picker");
        await rowShows(true, "in Player Number again");
        await B.comboPick(selectWith("Random"), function (o) { return o.value === "Fixed"; }, "the Input Reactive picker");
        await rowShows(false, "with Input Reactive on");
        await B.comboPick(selectWith("Random"), function (o) { return o.value === "Off"; }, "the Input Reactive picker");
        await rowShows(true, "with Input Reactive off again");
        out.records.push({ line: 11923, check: "the row and the line on games show in Player Number with Input Reactive off, and hide in Static and with Input Reactive on" });

        // A device from a PC's settings, which holds the time the box leaves out.
        B.step("Until the Game Closes");
        M.set(C(), "GameColorHoldSeconds", CLOSES);
        await holds("GameColorHoldSeconds", CLOSES, "as a PC's settings have it");
        location.hash = "#/home";
        await B.waitFor(function () { return !card(); }, 8000, "the card to go");
        location.hash = "#/pad/" + (slot + 1);
        await B.section(slot, "Lights & Sound");
        await rowShows(true, "once the card is made again");
        var closes = list(M.root().GameColorHold.AllChoices).filter(function (c) { return c.Seconds === CLOSES; })[0].Label;
        await B.waitFor(function () { return B.comboShows(picker()) === closes; }, 5000, "the row to show the time the device holds");
        lists(STEPS, "for a device from a PC's settings");
        B.click(row().querySelector(".quiet-reset"), "the row's reset");
        await holds("GameColorHoldSeconds", 15, "after the reset of a PC's time");
        out.notes.push("a device that holds Until the Game Closes shows it as its choice and does not list it, and the reset puts 15 back");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (document.querySelector(".ui-combo-popup")) document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
            if (asked && slot === null) slot = (await B.waitFor(function () { return S.navItems()[0]; }, 30000, "the run's controller")).PadIndex;
            if (slot !== null && S.navItemOf(slot)) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot });
                await B.waitFor(function () { return !S.navItemOf(slot); }, 10000, "the slot's delete");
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
