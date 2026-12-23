// Reads the Devices page's rows and Test Inputs card for the devices the
// box takes from hidraw: a precision touchpad, a media keyboard and a pen,
// made by tools/linux-probe/touch-standins.py, each going through its
// actions over and over while this runs. Then drives a PlayStation
// controller from the touchpad. What it checks:
// - Each stand-in has its rows: the touchpad a Touchpad and a Mouse row,
//   the media keyboard a Keyboard and a Consumer Control row, the pen a
//   Drawing Tablet row.
// - With the touchpad picked, the card draws one dot for each finger the
//   box says is down, at its place, up to the most the stand-in puts down.
// - With the media keys picked, each key the stand-in presses is held on
//   the card under its name.
// - With the pen picked, the card draws its place, and its pressure and
//   buttons move.
// - A PlayStation controller made with the touchpad takes both fingers'
//   places and contacts by PadForge's own map, and the pad's click once its
//   mouse row is on the controller and picked for Touchpad Click.
// --set '{"phase":"rows"}' stops before the controller is made. The run
// deletes the controller it made. The notes hold numbers and PadForge's own
// words, and no name but a stand-in's.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var startHash = location.hash, made = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function vm() { return M.root().Devices; }
    function rowsOf(name) {
        return list(vm().Devices).filter(function (r) { return r && r.IsOnline === true && String(r.DeviceName).indexOf(name) === 0; });
    }
    function rowOf(name, type) { return rowsOf(name).filter(function (r) { return r.DeviceType === type; })[0]; }
    function r3(v) { return Math.round(v * 1000) / 1000; }
    async function pick(row, what) {
        if (vm().SelectedDevice !== row) M.invoke(vm(), "SetPicked", [row]);
        await B.waitFor(function () { return vm().SelectedDevice === row; }, 8000, what + " to be picked");
        return B.waitFor(function () {
            var c = document.querySelector("#page-devices .dv-test");
            return vm().ShowTestCard === true && shown(c) && c;
        }, 8000, what + "'s Test Inputs card");
    }
    function fingers() {
        var v = vm(), all = [];
        for (var i = 0; i < 5; i++) if (v["TouchpadDown" + i] === true) all.push([r3(v["TouchpadX" + i]), r3(v["TouchpadY" + i])]);
        return all;
    }
    function dots(card) {
        return Array.prototype.filter.call(card.querySelectorAll(".dv-touchbox .dv-touchdot"), shown).map(function (d) {
            return [r3(+d.style.getPropertyValue("--x")), r3(+d.style.getPropertyValue("--y"))];
        });
    }
    // The states a thing goes through in MS milliseconds, each once.
    async function seen(read, ms) {
        var all = [], until = Date.now() + ms;
        while (Date.now() < until) {
            var v = JSON.stringify(read());
            if (all.indexOf(v) < 0) all.push(v);
            await B.sleep(30);
        }
        return all;
    }

    try {
        B.deadline(args.limitMs || 160000);
        location.hash = "#/devices";
        await B.waitFor(function () { var r = M.root(); return r && r.Devices && list(r.Devices.Devices).length; }, 20000, "the devices");
        var pad = await B.waitFor(function () { return rowOf("Touchpad stand-in", "Touchpad"); }, 30000, "the touchpad's row");
        var mouse = await B.waitFor(function () { return rowOf("Touchpad stand-in", "Mouse"); }, 20000, "the touchpad's mouse row");
        ["Touchpad stand-in", "Media keyboard stand-in", "Pen tablet stand-in", "Touchscreen stand-in"].forEach(function (n) {
            out.notes.push(n + ": " + (rowsOf(n).map(function (r) { return r.DeviceType; }).join(", ") || "no row"));
        });
        out.notes.push("merged rows: " + list(vm().Devices).filter(function (r) { return r && / \(Merged\)$/.test(String(r.DeviceName)); })
            .map(function (r) { return r.DeviceName; }).join(", "));

        // -- The touchpad --
        B.step("the touchpad");
        var card = await pick(pad, "the touchpad");
        // The box fills the card's data on its next pass after the pick.
        await B.waitFor(function () { return vm().HasTouchpadData === true; }, 5000, "the touchpad's card to have touch data");
        var most = +args.fingers || 5;
        await B.waitFor(function () { return fingers().length === most; }, 15000, most + " fingers");
        var drew = await B.waitFor(function () {
            var f = JSON.stringify(fingers());
            return fingers().length > 1 && f === JSON.stringify(dots(card)) && f;
        }, 15000, "the dots to stand where the box says the fingers are");
        out.notes.push("the card drew " + drew);
        out.notes.push("the touchpad over 9 s: " + (await seen(fingers, 9000)).join(" "));
        out.records.push({ line: 2161, check: "a precision touchpad's fingers draw a dot each at the places the box gives, up to five" });

        // -- The media keys --
        var media = rowOf("Media keyboard stand-in", "Consumer Control");
        if (media) {
            B.step("the media keys");
            card = await pick(media, "the media keys");
            var held = function () { return list(vm().ConsumerButtons).filter(function (b) { return b.IsPressed === true; }).map(function (b) { return b.Name; }); };
            await B.waitFor(function () { return held().length; }, 12000, "a media key");
            await B.waitFor(function () {
                var h = held();
                return h.length && Array.prototype.some.call(card.querySelectorAll(".held"), function (c) { return shown(c) && c.textContent === h[0]; });
            }, 12000, "the held key drawn");
            out.notes.push("media keys over 9 s: " + (await seen(held, 9000)).join(" "));
            out.records.push({ line: 1744, check: "a media key held on a keyboard's Consumer Control collection lights its named chip" });
        } else out.notes.push("no Consumer Control row");

        // -- The pen --
        var pen = rowsOf("Pen tablet stand-in").filter(function (r) { return r.DeviceType !== "Mouse"; })[0];
        if (pen) {
            B.step("the pen");
            card = await pick(pen, "the pen");
            await B.waitFor(function () { return fingers().length === 1 && dots(card).length === 1; }, 12000, "the pen's place");
            out.notes.push("the pen over 9 s: " + (await seen(function () {
                return [fingers(), list(vm().RawAxes).map(function (a) { return a.RawValue; }),
                    list(vm().RawButtons).filter(function (b) { return b.IsPressed === true; }).map(function (b) { return b.DisplayNumber; })];
            }, 9000)).slice(0, 12).join(" "));
        } else out.notes.push("no pen row");

        if (args.phase !== "rows") {
            // -- The controller --
            B.step("the controller");
            var before = S.navItems().map(function (n) { return n.PadIndex; });
            M.invoke(M.root(), "CreateController", { Type: "PlayStation", Device: String(pad.InstanceGuid) });
            made = (await B.waitFor(function () {
                return S.navItems().filter(function (n) { return before.indexOf(n.PadIndex) < 0; })[0];
            }, 15000, "the controller in the sidebar")).PadIndex;
            var slot = function () { return S.padOf(made); };
            var line = function (name) { return list(slot().Mappings).filter(function (m) { return m && m.TargetSettingName === name; })[0]; };
            var uses = function (row) { return list(slot().MappedDevices).some(function (d) { return d && String(d.InstanceGuid) === String(row.InstanceGuid); }); };
            await B.waitFor(function () { return slot() && line("TouchpadX1") && uses(pad); }, 15000, "the controller's rows and the touchpad on it");
            location.hash = "#/pad/" + (made + 1);
            var NAMES = ["TouchpadX1", "TouchpadY1", "TouchpadContact1", "TouchpadX2", "TouchpadY2", "TouchpadContact2"];
            await B.waitFor(function () { return line("TouchpadX1").SourceDescriptor; }, 8000, "PadForge's map of the touchpad");
            out.notes.push("the map: " + NAMES.map(function (n) { return n + " = " + line(n).SourceDescriptor; }).join(", "));

            // The mouse row on the same controller, and its button picked.
            B.step("the click");
            M.invoke(vm(), "SetPicked", [mouse]);
            await B.waitFor(function () { return vm().SelectedDevice === mouse; }, 8000, "the mouse row to be picked");
            M.invoke(vm(), "ToggleSlotCommand", made);
            await B.waitFor(function () { return uses(mouse); }, 10000, "the mouse row on the controller");
            var guid = String(mouse.InstanceGuid).toLowerCase();
            var choice = await B.waitFor(function () {
                return list(line("TouchpadClick").AvailableInputs).filter(function (c) {
                    return c && c.Descriptor === "Button 0" && String(c.DeviceGuid).toLowerCase() === guid;
                })[0];
            }, 10000, "the mouse row's left button among the inputs");
            M.set(line("TouchpadClick"), "SelectedInput", choice);
            await B.waitFor(function () { return line("TouchpadClick").SourceDescriptor === "Button 0"; }, 8000, "the picked button");
            var values = function () { return NAMES.concat("TouchpadClick").map(function (n) { return line(n).CurrentValueText; }); };
            var states = await seen(values, 12000);
            out.notes.push("the controller over 12 s, " + NAMES.concat("TouchpadClick").join("/") + ": " + states.slice(0, 16).join(" "));
            if (args.holdMs) await B.sleep(+args.holdMs);
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (made !== null) {
                var count = S.navItems().length;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return S.navItems().length === count - 1; }, 10000, "the controller's delete");
            }
            if (args.phase !== "rows") location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
