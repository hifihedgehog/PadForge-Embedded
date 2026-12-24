// Clicks the Lighting card's Lighting Control line (pages/pad-lights.js,
// PadPage.xaml 12192-12260 at b09a9a31c) and the Lighting group's route line
// (10701-10704) for a lit mouse that is not plugged in, on a controller a
// second device keeps. A slot whose devices are all away has no
// controller (InputManager.Step5.VirtualDevices.cs 2908-2931), and the
// route line names a route only for a slot that has one
// (PeripheralRouteText.cs 152-216, PeripheralOutputs.SlotLive). The box
// finds no lit device on Linux, so the mouse's
// lighting comes from bits saved on its record, which the host leaves
// alone while the device is away (PeripheralOutputHost.cs 745): 2 its
// lighting, 4 the first hold and 8 the second (UserDevice.cs 519-548).
//
// --set {"phase":"setup"} makes an Xbox controller holding
// uinput-joystick.c's PadForge Test Joystick, drops uinput-mouse.c's PadForge
// Test Mouse on its card (OnSidebarCardDrop) and leaves the controller.
// The mouse is then unplugged, the box stopped, the mouse record's
// PeripheralOutputs set and the box started again.
//
// --set {"phase":"test","bits":N,"startHold":H} picks the mouse in the pad
// page's device list, opens Lights & Sound and checks, for the hold
// OfferedLightingHold gives for N (PadPage.xaml.cs 633-639):
// - The line stands in the Lighting card's tray with its words and its
//   icon. A device that offers no hold has the line alone, which does not
//   open and has no hint (ShowLightingControlLine, 687-702).
// - The switch writes PeripheralLightingEnabled, the line's icon lights
//   with it, and the route line shows the box's words while it is on and
//   hides when it is off, the switch keeping the focus. Its reset turns
//   it off (DeviceSlotConfig.cs).
// - For a device that offers a hold, the Lighting Hold row: its options,
//   the last one collapsed and disabled where the device does not offer
//   it, so the open list leaves it out, the keys step over it and a saved
//   pick of it still shows in the closed box, its tooltip, its cap, each
//   pick and its reset (ShowLightingHold, 641-685, SizeLightingHold,
//   288-309). H is the hold the run starts at.
// A run at bits 14 ends with the last option picked, for a run at bits 6
// to start from. Every write is read back on a fresh connection. Run it on
// a board with the settings copied first and put back after. The notes
// name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], keep = false, focused = false, cfgId = null;
    var MOUSE = "PadForge Test Mouse", STICK = "PadForge Test Joystick";
    var Q = String.fromCharCode(0x2019);
    // PadForge's words (Strings.resx at bb59658c8).
    var W = {
        header: "Lighting Control", // 2022
        hint: "Control This Device" + Q + "s Lighting, Lighting Hold", // 2023
        sw: "Control This Device" + Q + "s Lighting", // 2021
        hold: "Lighting Hold", // 2025
        asleep: "This device has not answered yet. Its colors show once it wakes up.", // 2043
        reset: "Reset {0}", // 2087
        tip: "Colors Only leaves the device" + Q + "s power saving and its saved profile alone. Choose Colors and "
            + "Lighting Power when the device" + Q + "s own idle effect takes the color away. The device then stops "
            + "dimming its lights by itself. Choose the last option when the device shows its own profile" + Q
            + "s lighting over the color. Its on-board memory mode then goes off while it is lit and back on when "
            + "it stops, and while it is off the profile saved on the device (its buttons, DPI, and report rate) "
            + "does not apply.", // 2029
        tipNoHost: "Colors Only leaves the device" + Q + "s power saving and its saved profile alone. Choose Colors "
            + "and Lighting Power when the device" + Q + "s own idle effect takes the color away. The device then "
            + "stops dimming its lights by itself." // 2030
    };
    // PeripheralClaimLevel's names and their words, in the list's order
    // (PadPage.xaml 12257-12259, Strings.resx 2082-2084).
    var HOLDS = [["Colors", "Colors Only"], ["Power", "Colors and Lighting Power"],
        ["HostMode", "Colors, Lighting Power, and On-Board Memory Mode Off"]];
    var writes = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check, file) { out.records.push(file ? { file: file, line: line, check: check } : { line: line, check: check }); }
    function C() { return M.byId(cfgId); }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function card() { var l = lights(); return l && l.querySelector(".lighting-card"); }
    function line() { var c = card(); return c && c.querySelector('[data-ui="FoldCard"][data-state-key="Pad.Lights.Control"]'); }
    function route() { var l = lights(); return l && l.querySelector(".peripheral-lighting-panel > .peripheral-route"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function guid(v) { return v && typeof v === "object" ? String(v.InstanceGuid) : ""; }
    function holdsDevice(pi, row) {
        var p = S.padOf(pi);
        return !!p && list(p.MappedDevices).some(function (d) { return guid(d) === String(row.InstanceGuid); });
    }

    // The member holds want on the page's model, then on a fresh
    // connection.
    async function holds(prop, want, what) {
        try {
            await B.waitFor(function () { var c = C(); return !!c && c[prop] === want; }, 6000, what);
        } catch (e) {
            var c = C();
            throw new Error(String(e && e.message || e) + ": the page's model reads " + (c && c[prop]));
        }
        var f = await B.fresh(), o = f.obj(cfgId);
        if (!o || o[prop] !== want) throw new Error(what + ": a fresh connection reads " + (o && o[prop]));
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The route's words the box sent for the picked device.
    function sentRoute(pad) {
        var caps = pad.SelectedDeviceCaps;
        return caps && typeof caps.peripheralLightingRoute === "string" ? caps.peripheralLightingRoute : null;
    }

    async function setup() {
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var rows = await B.waitFor(function () {
            var all = list(M.root().Devices.Devices);
            function named(n) { return all.filter(function (r) { return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === n; }); }
            var m = named(MOUSE), s = named(STICK);
            return m.length === 1 && s.length === 1 && { mouse: m[0], stick: s[0] };
        }, 20000, "one connected test mouse and one connected test joystick");
        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows.stick.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        await B.waitFor(function () { return holdsDevice(pi, rows.stick); }, 10000, "the controller to hold the joystick");
        B.step("the mouse onto the controller");
        M.invoke(M.root(), "OnSidebarCardDrop", { PadIndex: pi, Devices: [{ $ref: rows.mouse.$id }] });
        await B.waitFor(function () { return holdsDevice(pi, rows.mouse) && holdsDevice(pi, rows.stick); }, 10000, "the controller to hold both devices");
        keep = true;
        out.notes.push("made slot " + pi + ", holding the test joystick and the test mouse, and left it");
    }

    async function test() {
        var bits = args.bits;
        if (typeof bits !== "number") throw new Error("the run names no bits");
        var offered = bits & 4 ? (bits & 8 ? 2 : 1) : 0;
        var start = HOLDS.filter(function (h) { return h[0] === (args.startHold || "Colors"); })[0];
        if (!start) throw new Error("the run starts at no hold named " + args.startHold);
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers: run the setup first");
        var pi = S.navItems()[0].PadIndex;
        var mouse = await B.waitFor(function () {
            var m = list(M.root().Devices.Devices).filter(function (r) { return r && r.ProductName === MOUSE; });
            return m.length === 1 && m[0];
        }, 20000, "the test mouse's row");
        if (mouse.IsOnline === true) throw new Error("the test mouse is connected: unplug it first");
        await B.waitFor(function () { return holdsDevice(pi, mouse); }, 10000, "the controller to hold the mouse");
        var entry = list(S.padOf(pi).MappedDevices).filter(function (d) { return guid(d) === String(mouse.InstanceGuid); })[0];

        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);

        // -- The device, then its Lights & Sound, which the joystick has
        // none of --
        B.step("the mouse's pill");
        var pill = await B.waitFor(function () {
            var p = Array.prototype.filter.call(document.querySelectorAll(".pad-device"), function (x) {
                var n = x.querySelector(".pad-device-name");
                return n && n.textContent === entry.Name;
            });
            return p.length === 1 && p[0];
        }, 10000, "the mouse's pill");
        if (!pill.classList.contains("offline")) throw new Error("the mouse's pill does not show it away");
        await realClick(pill, "the mouse's pill");
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && guid(p.SelectedMappedDevice) === String(mouse.InstanceGuid) && p.SelectedDeviceCaps
                && p.SelectedDeviceCaps.hasPeripheralLighting === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 10000, "the mouse picked, with lighting");
        cfgId = pad.DeviceConfig.$id;
        var strip = await B.waitFor(function () {
            var b = Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (x) {
                var n = x.querySelector(".section-name");
                return n && n.textContent === "Lights & Sound" && shown(x);
            });
            return b.length === 1 && b[0];
        }, 10000, "the Lights & Sound button");
        B.click(strip, "Lights & Sound");
        if (pad.SelectedDeviceCaps.vendorLightingRow === true) throw new Error("the mouse reads as a vendor's lighting row");
        if (pad.SelectedDeviceCaps.offeredHold !== offered)
            throw new Error("the box offers hold " + pad.SelectedDeviceCaps.offeredHold + " for bits " + bits + ", not " + offered);
        out.notes.push("bits " + bits + ": the box offers hold " + offered);

        // -- The line --
        B.step("the line");
        var ln = await B.waitFor(function () { return shown(line()) && line(); }, 10000, "the Lighting Control line");
        var tray = one(card(), ".part-tray", "the card's tray");
        if (ln.parentNode !== tray) throw new Error("the Lighting Control line is not in the card's tray");
        var head = one(ln, ".fold-line > .fold-head", "the line's head");
        var words = [one(ln, ".fold-header", "the header").textContent, one(ln, ".fold-hint", "the hint").textContent];
        if (words[0] !== W.header || words[1] !== (offered >= 1 ? W.hint : ""))
            throw new Error("the line's words are " + JSON.stringify(words));
        if (ln.getAttribute("data-symbol") !== "Power24" || ln.getAttribute("data-size") !== "22.17")
            throw new Error("the line's icon is " + ln.getAttribute("data-symbol") + " at " + ln.getAttribute("data-size"));
        var swEl = one(ln, '.fold-line .fold-end > .fold-switch', "the line's switch");
        var box = one(swEl, "label.switch-check-box", "the switch");
        var input = one(box, 'input[type="checkbox"]', "the switch's box");
        var swReset = one(swEl, 'button[data-ui="SettingResetButton"]', "the switch's reset");
        if (input.getAttribute("aria-label") !== W.sw) throw new Error("the switch's name is " + input.getAttribute("aria-label"));
        if (swReset.title !== W.reset.replace("{0}", W.sw)) throw new Error("the switch's reset reads " + swReset.title);
        var noHold = false;
        if (offered < 1) {
            if (ln.getAttribute("data-can-open") !== "false" || head.tabIndex !== -1)
                throw new Error("the line of a device that offers no hold can open");
            // Its name takes no click: a press there opens nothing.
            head.scrollIntoView({ block: "center", inline: "nearest" });
            var hr = head.getBoundingClientRect(), hx = hr.left + hr.width / 2, hy = hr.top + hr.height / 2;
            await B.mouse("mouseMoved", hx, hy, 0);
            await B.mouse("mousePressed", hx, hy, 1);
            await B.mouse("mouseReleased", hx, hy, 0);
            await B.sleep(300);
            if (ln.classList.contains("expanded") || ln.querySelector(".setting-row"))
                throw new Error("the line of a device that offers no hold opened or holds a row");
            noHold = true;
        }

        // -- The switch and the route line --
        B.step("the switch");
        await holds("PeripheralLightingEnabled", false, "the switch at the start");
        if (ln.hasAttribute("data-on")) throw new Error("the line's icon is lit with the switch off");
        var rt = route();
        if (!rt) throw new Error("no route line");
        if (sentRoute(S.padOf(pi)) !== "" || shown(rt))
            throw new Error("the route line shows with the switch off: " + JSON.stringify(sentRoute(S.padOf(pi))));
        input.focus();
        if (document.activeElement !== input) throw new Error("the switch did not take the focus");
        await realClick(box, "the switch");
        await holds("PeripheralLightingEnabled", true, "the switch on");
        writes.push("PeripheralLightingEnabled=true");
        await B.waitFor(function () { return ln.hasAttribute("data-on"); }, 3000, "the line's icon to light");
        var words2 = await B.waitFor(function () { var w = sentRoute(S.padOf(pi)); return w ? w : false; }, 6000, "the box's route words with the switch on");
        if (words2 !== W.asleep) throw new Error("the box's route words are " + JSON.stringify(words2));
        await B.waitFor(function () { return route() === rt && shown(rt) && rt.textContent === words2; }, 3000, "the route line to show the box's words");
        if (line() !== ln || !input.isConnected) throw new Error("the section drew again for the route's words");
        if (document.activeElement !== input) throw new Error("the switch lost the focus to " + (document.activeElement && document.activeElement.tagName));
        B.click(swReset, "the switch's reset");
        await holds("PeripheralLightingEnabled", false, "the switch's reset");
        writes.push("PeripheralLightingEnabled=false (reset)");
        await B.waitFor(function () { return !ln.hasAttribute("data-on"); }, 3000, "the line's icon to go dark");
        await B.waitFor(function () { return sentRoute(S.padOf(pi)) === "" && route() === rt && !shown(rt); }, 6000, "the route line to hide");
        rec(12207, "the Lighting Control switch shows for a lit mouse in the line in the Lighting card's tray, with the line's words and its Power icon, "
            + "lit while the switch is on, and writes PeripheralLightingEnabled. Read on a fresh connection"
            + (noHold ? ". For a lit mouse that offers no hold the line has no hint, and a press on its name opens nothing (PadPage.xaml.cs 687)" : ""));
        rec(12211, "the Lighting Control switch's reset, named for the switch, turns PeripheralLightingEnabled off and the line's icon goes dark. "
            + "Read on a fresh connection");
        rec(10702, "the lighting route line shows the box's words for a lit mouse that is away while its switch is on and a second "
            + "device keeps the controller, and hides when the switch is off. The switch keeps the focus while the words change");

        if (offered < 1) {
            out.notes.push("writes in order: " + writes.join(", "));
            return;
        }

        // -- The Lighting Hold row --
        B.step("the Lighting Hold row");
        if (head.getAttribute("aria-expanded") !== "true") B.click(head, "the line's head");
        var row = await B.waitFor(function () {
            var r = ln.querySelectorAll(".fold-stack > .setting-row, .fold-body .setting-row");
            return head.getAttribute("aria-expanded") === "true" && r.length === 1 && shown(r[0]) && r[0];
        }, 3000, "the line to open to its row");
        var label = one(row, ".dz-label", "the row's label");
        if (label.textContent !== W.hold) throw new Error("the row's label is " + label.textContent);
        var picker = one(row, 'select[data-ui="ComboBox"]', "the Lighting Hold picker");
        var holdReset = one(row, 'button[data-ui="SettingResetButton"]', "the row's reset");
        if (holdReset.title !== W.reset.replace("{0}", W.hold)) throw new Error("the row's reset reads " + holdReset.title);
        var cbox = picker.boxCombo && picker.boxCombo.box;
        if (!cbox) throw new Error("the Lighting Hold picker is no shared ComboBox");
        var opts = Array.prototype.map.call(picker.options, function (o) { return [o.value, o.textContent, o.hidden, o.disabled]; });
        var wantOpts = HOLDS.map(function (h, i) { var away = i === 2 && offered < 2; return [h[0], h[1], away, away]; });
        if (JSON.stringify(opts) !== JSON.stringify(wantOpts)) throw new Error("the picker's options are " + JSON.stringify(opts));
        var tip = offered >= 2 ? W.tip : W.tipNoHost;
        if (cbox.title !== tip) throw new Error("the closed box's tooltip is not " + (offered >= 2 ? "the full one" : "the one without the last option"));
        // The cap: the widest option in the box's own face, rounded up,
        // with the closed box's 52 and 8 of slack (LightingHoldCap,
        // 274-286).
        var cs = getComputedStyle(cbox), meter = document.createElement("canvas").getContext("2d");
        meter.font = cs.fontStyle + " " + cs.fontWeight + " " + cs.fontSize + " " + cs.fontFamily;
        var widest = 0;
        HOLDS.forEach(function (h) { widest = Math.max(widest, meter.measureText(h[1]).width); });
        var cap = Math.ceil(widest) + 60;
        await B.waitFor(function () { return cbox.style.maxWidth === cap + "px"; }, 3000, "the picker's cap at " + cap);
        var wide = cbox.getBoundingClientRect().width;
        if (wide < 120 - 0.5 || wide > cap + 0.5) throw new Error("the closed box is " + wide + " wide, outside 120 to " + cap);
        out.notes.push("the picker's cap is " + cap + " and its box " + Math.round(wide) + " wide");
        await holds("PeripheralClaimLevel", start[0], "the hold at the start");
        if (B.comboShows(picker) !== start[1]) throw new Error("the closed box shows " + B.comboShows(picker) + " at " + start[0]);

        // The open list.
        await B.openList(cbox, "the Lighting Hold picker");
        var popup = await B.waitFor(function () { return document.querySelector(".ui-combo-popup"); }, 2000, "the picker's list");
        var items = Array.prototype.filter.call(popup.querySelectorAll(".ui-combo-item"), function (x) { return shown(x); });
        var seen = items.map(function (x) { return x.textContent; });
        var wantSeen = HOLDS.slice(0, offered >= 2 ? 3 : 2).map(function (h) { return h[1]; });
        if (JSON.stringify(seen) !== JSON.stringify(wantSeen)) throw new Error("the open list shows " + JSON.stringify(seen));
        B.click(cbox, "the Lighting Hold picker, to close its list");
        await B.waitFor(function () { return !document.querySelector(".ui-combo-popup"); }, 2000, "the picker's list to close");

        async function pick(value, what) {
            await B.comboPick(picker, function (o) { return o.value === value; }, what);
            await holds("PeripheralClaimLevel", value, what + " " + value);
            writes.push("PeripheralClaimLevel=" + value);
        }
        B.step("the picks");
        await pick("Power", "Lighting Hold");
        if (offered >= 2) {
            await pick("HostMode", "Lighting Hold");
            if (B.comboShows(picker) !== HOLDS[2][1]) throw new Error("the closed box shows " + B.comboShows(picker) + " at HostMode");
        } else {
            // The keys step over the last option: Down from Power stays.
            await B.press(cbox, "ArrowDown", "the closed picker");
            await B.sleep(600);
            if (picker.value !== "Power" || C().PeripheralClaimLevel !== "Power")
                throw new Error("Down from Power moved the pick to " + picker.value);
            var f = await B.fresh();
            if (f.obj(cfgId).PeripheralClaimLevel !== "Power") throw new Error("Down from Power wrote " + f.obj(cfgId).PeripheralClaimLevel);
        }
        B.click(holdReset, "the row's reset");
        await holds("PeripheralClaimLevel", "Colors", "the row's reset");
        writes.push("PeripheralClaimLevel=Colors (reset)");
        if (B.comboShows(picker) !== HOLDS[0][1]) throw new Error("the closed box shows " + B.comboShows(picker) + " after the reset");
        if (offered >= 2) {
            // Left at the last option for a run that offers one hold.
            await pick("HostMode", "Lighting Hold");
            rec(12244, "Lighting Hold, for a lit mouse that offers both holds, lists its three options with the full tooltip, its "
                + "box is capped at its widest option, each pick writes PeripheralClaimLevel and its reset sets Colors Only. "
                + "Read on a fresh connection");
        } else if (start[0] === "HostMode") {
            // Not a record: 12244's is the run that offers both holds.
            out.notes.push("for a lit mouse that offers one hold, Lighting Hold's last option is out of the open list, Down steps over it, "
                + "a saved pick of it shows in the closed box, and the tooltip stops before the sentences that name it (PadPage.xaml.cs 641-685). "
                + "Its picks and reset write PeripheralClaimLevel. Read on a fresh connection");
        } else {
            out.notes.push("the run started at " + start[0] + ", so it proves nothing of a saved pick of the last option");
        }
        out.notes.push("writes in order: " + writes.join(", "));
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (args.phase === "setup") await setup();
        else if (args.phase === "test") await test();
        else throw new Error("the run names no phase");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
        if (writes.length) out.notes.push("writes in order: " + writes.join(", "));
    } finally {
        try {
            if (focused) await B.focusPage(false);
            if (!keep) {
                var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
                for (var q = 0; q < left.length; q++) {
                    var i2 = left[q];
                    M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                    await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
                }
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
