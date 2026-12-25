// Clicks the Lighting card's Indicator LEDs line (pages/pad-lights.js,
// PadPage.xaml 11927-12190) on a box with a DualSense: the test one that
// tools/linux-probe/uhid-persona.c makes. The run makes an
// Xbox controller holding that device, as lights-colors.js does, opens its
// Lights & Sound section and reads each write back on a fresh connection.
// What it checks:
// - The line stands first in the Lighting card's tray with its words, its
//   icon and its summary, the brightness's name (11927-11946).
// - LED Brightness writes Medium and Low and the summary follows, and its
//   reset sets High (DeviceSlotConfig.cs 1859-1861 at bb59658c8).
// - Player Pattern's open list draws each item's five pips as its
//   template does (11995-12154), each pick writes its PlayerLedMode and the
//   closed box shows the pick's pips, and the reset sets Player Number
//   (1863-1865).
// - Mute LED Mode writes Solid, Pulse and Follow Audio Device, the Audio
//   Device row shows with the last alone, and the reset sets Off
//   (1867-1869).
// - Opening the Audio Device list sends MicLedDevicePicker_DropDownOpened
//   and the box answers with a new MicLedAvailableDevices, where the second
//   before the list opened brought none. The row's reset empties the
//   picked endpoint (SettingResetCommands.cs 827-840), here one the run
//   sets itself that the box does not list. The box lists its ALSA cards'
//   devices as the endpoints (model/shims/BoundaryAudioEndpoints.cs).
// - The line's Reset All (ResetIndicatorLedsAllCommand, 1781-1788).
// What reaches the device is read from the test DualSense's own log after
// the run: output report 0x02 carries the mute LED at byte 9, the
// brightness at 43 and the player row at 44 (HIDMaestro's
// dualsense-composite profile, and SDL_hidapi_ps5.c 175 and 183-184 in the
// SDL fork at 7bd9f13988). The notes give the order of the writes for that
// reading. The controller is deleted at the end, whatever happened before.
// Run it with the settings copied first and put back after, and
// the test DualSense running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, cfgId = null, padId = null;
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    // Player Pattern's items in their order, with the pips each draws: o
    // lit, - unlit, a an ember outline (pages/pad-lights.js, LED_PATTERNS).
    var PATTERNS = [
        ["PlayerNumber", "aaaaa"], ["Off", "-----"], ["Player1", "--o--"], ["Player2", "-o-o-"],
        ["Player3", "o-o-o"], ["Player4", "oo-oo"], ["All", "ooooo"], ["Battery", "ooo--"]
    ];
    var PIP_KIND = { o: "on", "-": "off", a: "auto" };
    var writes = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function C() { return M.byId(cfgId); }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function card() { var l = lights(); return l && l.querySelector(".lighting-card"); }
    function line() { var c = card(); return c && c.querySelector('[data-ui="FoldCard"][data-state-key="Pad.Lights.Indicators"]'); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function same(o, props, want) { return !!o && props.every(function (p, i) { return o[p] === want[i]; }); }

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
    function summary() { var s = line() && line().querySelector(".fold-line .fold-summary"); return s ? s.textContent : null; }
    function rows() { return line().querySelectorAll(".fold-stack > .setting-row"); }
    function pickerOf(row) { return one(row, 'select[data-ui="ComboBox"]', "the row's picker"); }
    function resetOf(row, kind) { return one(row, 'button[data-ui="' + (kind || "ResetButton") + '"]', "the row's reset"); }
    // The pips a node draws, as o, - and a.
    function pipsOf(node) {
        return Array.prototype.map.call(node.querySelectorAll(".led-pip"), function (p) {
            return p.classList.contains("on") ? "o" : p.classList.contains("auto") ? "a" : p.classList.contains("off") ? "-" : "?";
        }).join("");
    }
    async function pick(select, value, prop, what) {
        await B.comboPick(select, function (o) { return o.value === value; }, what);
        await holds([prop], [value], what + " " + value);
        writes.push(prop + "=" + value);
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
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasIndicatorLeds === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with indicator LEDs");
        cfgId = pad.DeviceConfig.$id;
        padId = pad.$id;
        out.notes.push("made slot " + pi + ", whose device has indicator LEDs");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        // The section's button by its name once the page draws it, clicked
        // once the controller's tab rests, as key-colors.js clicks it: a
        // click while the box still settles a new controller's tab is taken
        // back by the box's answer (pages/pad.js, followsBox). Its words are
        // Pad_Section_Lights (Strings.resx 5350).
        var strip = await B.waitFor(function () {
            var b = Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (x) {
                var n = x.querySelector(".section-name");
                return n && n.textContent === "Lights & Sound" && shown(x);
            });
            return b.length === 1 && b[0];
        }, 10000, "the Lights & Sound button");
        var restFrom = Date.now(), lastTab = pad.SelectedConfigTab;
        await B.waitFor(function () {
            if (pad.SelectedConfigTab !== lastTab) { lastTab = pad.SelectedConfigTab; restFrom = Date.now(); }
            return window.padforge.pad.sentTab(pad) === -1 && Date.now() - restFrom >= 1000;
        }, 10000, "the controller's tab at rest");
        B.click(strip, "Lights & Sound");
        await B.waitFor(function () { return strip.getAttribute("aria-checked") === "true"; }, 5000, "the Lights & Sound button pressed");
        await B.ownOffer();

        // -- The line --
        B.step("the line");
        var ln = await B.waitFor(function () { return shown(line()) && line(); }, 10000, "the Indicator LEDs line");
        var tray = one(card(), ".part-tray", "the card's tray");
        if (tray.firstElementChild !== ln) throw new Error("the Indicator LEDs line is not the tray's first");
        var head = one(ln, ".fold-line > .fold-head", "the line's head");
        var words = [one(ln, ".fold-header", "the header").textContent, one(ln, ".fold-hint", "the hint").textContent];
        if (words[0] !== "Indicator LEDs" || words[1] !== "LED Brightness, Player Pattern, Mute LED Mode")
            throw new Error("the line's words are " + JSON.stringify(words));
        if (ln.getAttribute("data-symbol") !== "GridCircles24" || ln.getAttribute("data-size") !== "20.83")
            throw new Error("the line's icon is " + ln.getAttribute("data-symbol") + " at " + ln.getAttribute("data-size"));
        if (head.getAttribute("aria-expanded") !== "true") B.click(head, "the line's head");
        await B.waitFor(function () { return head.getAttribute("aria-expanded") === "true" && rows().length === 4; }, 3000, "the line to open");
        var r = rows();
        var bright = r[0], pattern = r[1], mute = r[2], device = r[3];
        if (shown(device)) throw new Error("the Audio Device row shows while the mute LED does not follow a device");
        await holds(["PlayerLedBrightness", "PlayerLedMode", "MicLedMode", "MicLedFollowDeviceId"], ["High", "PlayerNumber", "Off", ""], "the line's defaults");
        if (summary() !== "High") throw new Error("the summary reads " + summary() + " at High");

        // -- LED Brightness --
        B.step("LED Brightness");
        await pick(pickerOf(bright), "Medium", "PlayerLedBrightness", "LED Brightness");
        await B.waitFor(function () { return summary() === "Medium"; }, 3000, "the summary at Medium");
        await pick(pickerOf(bright), "Low", "PlayerLedBrightness", "LED Brightness");
        await B.waitFor(function () { return summary() === "Low"; }, 3000, "the summary at Low");
        B.click(resetOf(bright), "LED Brightness's reset");
        await holds(["PlayerLedBrightness"], ["High"], "LED Brightness's reset");
        writes.push("PlayerLedBrightness=High (reset)");
        await B.waitFor(function () { return summary() === "High"; }, 3000, "the summary at High");
        rec(11953, "LED Brightness writes Medium and Low and the line's summary reads each, and its reset sets High. Read on a fresh connection");

        // -- Player Pattern --
        B.step("Player Pattern's list");
        var pat = pickerOf(pattern);
        await B.openList(pat.boxCombo.box, "Player Pattern");
        var popup = await B.listAtRest("Player Pattern");
        var items = popup.querySelectorAll(".ui-combo-item");
        if (items.length !== PATTERNS.length) throw new Error("Player Pattern's list has " + items.length + " items");
        PATTERNS.forEach(function (p, i) {
            var got = pipsOf(items[i]);
            if (got !== p[1]) throw new Error("item " + (i + 1) + " draws " + got + ", not " + p[1]);
            var w = items[i].querySelector(".led-pattern-words");
            if (!w || w.textContent !== pat.options[i].textContent) throw new Error("item " + (i + 1) + "'s words are not its option's");
        });
        var item = popup.querySelectorAll(".ui-combo-item")[1];
        B.click(item, "Player Pattern's Off", { noScroll: true });
        await holds(["PlayerLedMode"], ["Off"], "Player Pattern Off");
        writes.push("PlayerLedMode=Off");
        // Battery comes right after Off: a full or unknown charge lights all
        // five pips (Ds5EffectSynthesizer.cs 182-186), the byte All writes,
        // so after All the device's log would show no change for it.
        var order = [7, 2, 3, 4, 5, 6];
        for (var k = 0; k < order.length; k++) {
            var p = PATTERNS[order[k]];
            B.step("Player Pattern " + p[0]);
            await pick(pat, p[0], "PlayerLedMode", "Player Pattern");
            var closed = pat.boxCombo.box.querySelector(".ui-combo-text");
            if (!closed || pipsOf(closed) !== p[1]) throw new Error("the closed box shows " + (closed ? pipsOf(closed) : "nothing") + " for " + p[0]);
        }
        B.click(resetOf(pattern), "Player Pattern's reset");
        await holds(["PlayerLedMode"], ["PlayerNumber"], "Player Pattern's reset");
        writes.push("PlayerLedMode=PlayerNumber (reset)");
        await B.waitFor(function () { var t = pat.boxCombo.box.querySelector(".ui-combo-text"); return t && pipsOf(t) === "aaaaa"; }, 3000, "the closed box's pips at Player Number");
        rec(11985, "Player Pattern's list draws each item's five pips as its template does, Off, Battery, Player 1 to 4 and All each "
            + "write their PlayerLedMode with the closed box showing the pick's pips, and its reset sets Player Number. Read on a fresh connection");

        // -- Mute LED Mode and the Audio Device row --
        B.step("Mute LED Mode");
        var mp = pickerOf(mute);
        await pick(mp, "Solid", "MicLedMode", "Mute LED Mode");
        if (shown(device)) throw new Error("the Audio Device row shows at Solid");
        await pick(mp, "Pulse", "MicLedMode", "Mute LED Mode");
        await pick(mp, "FollowDeviceMute", "MicLedMode", "Mute LED Mode");
        await holds(["IsMicLedFollowDevice"], [true], "IsMicLedFollowDevice at Follow Audio Device");
        await B.waitFor(function () { return shown(device); }, 3000, "the Audio Device row at Follow Audio Device");

        B.step("the Audio Device list");
        var dp = pickerOf(device);
        var before = C().MicLedAvailableDevices;
        out.notes.push("endpoints the box lists: " + list(before).length);
        var heard = B.tap(cfgId, ["MicLedAvailableDevices"]), asked = B.asks(["MicLedDevicePicker_DropDownOpened"]);
        var quiet, came, calls;
        try {
            await B.sleep(1000);
            quiet = heard.got.length;
            await B.openList(dp.boxCombo.box, "Audio Device");
            await B.waitFor(function () { return document.querySelector(".ui-combo-popup"); }, 2000, "the Audio Device list");
            await B.waitFor(function () { return heard.got.length > quiet; }, 5000, "a new MicLedAvailableDevices after the list opened");
            came = heard.got.length - quiet;
        } finally {
            calls = asked.stop();
            heard.stop();
        }
        if (quiet !== 0) throw new Error(quiet + " MicLedAvailableDevices changes came in the second before the list opened");
        if (calls.length !== 1 || calls[0].id !== padId) throw new Error("the list sent " + calls.length + " calls, or not on the pad");
        if (C().MicLedAvailableDevices === before) throw new Error("the page's model kept the old list");
        out.notes.push("the Audio Device list's opening sent 1 call on the pad, and " + came + " new list came back, where the second before brought 0");
        await B.press(dp.boxCombo.box, "Escape", "the Audio Device list");
        await B.waitFor(function () { return !document.querySelector(".ui-combo-popup"); }, 2000, "the Audio Device list to close");

        B.step("the Audio Device reset");
        M.set(C(), "MicLedFollowDeviceId", "padforge-test-endpoint");
        await holds(["MicLedFollowDeviceId"], ["padforge-test-endpoint"], "a picked endpoint set by the run");
        if (dp.selectedIndex !== -1) throw new Error("the picker shows an item for an endpoint its list lacks");
        B.click(resetOf(device, "SettingResetButton"), "the Audio Device reset");
        await holds(["MicLedFollowDeviceId"], [""], "the Audio Device reset");
        rec(12177, "Audio Device shows only while the mute LED follows a device. Its list's opening sends MicLedDevicePicker_DropDownOpened "
            + "on the pad and the box sends a new MicLedAvailableDevices, none coming in the second before, an endpoint the list lacks shows no "
            + "item, and its reset empties MicLedFollowDeviceId. Read on a fresh connection");

        B.click(resetOf(mute), "Mute LED Mode's reset");
        await holds(["MicLedMode", "IsMicLedFollowDevice"], ["Off", false], "Mute LED Mode's reset");
        writes.push("MicLedMode=Off (reset)");
        await B.waitFor(function () { return !shown(device); }, 3000, "the Audio Device row to hide at Off");
        rec(12158, "Mute LED Mode writes Solid, Pulse and Follow Audio Device, the Audio Device row showing with the last alone, and its "
            + "reset sets Off. Read on a fresh connection");

        // -- The line's Reset All --
        B.step("Reset All");
        await pick(pickerOf(bright), "Low", "PlayerLedBrightness", "LED Brightness");
        await pick(pat, "All", "PlayerLedMode", "Player Pattern");
        await pick(mp, "Pulse", "MicLedMode", "Mute LED Mode");
        await realClick(one(ln, 'button[data-ui="ResetAllButton"]', "the line's Reset All"), "the line's Reset All");
        await holds(["PlayerLedBrightness", "PlayerLedMode", "MicLedMode", "MicLedFollowDeviceId"], ["High", "PlayerNumber", "Off", ""], "the line's Reset All");
        writes.push("Reset All: High, PlayerNumber, Off");
        if (summary() !== "High") throw new Error("the summary reads " + summary() + " after Reset All");
        rec(11932, "the line's Reset All, from Low, All and Pulse, sets High, Player Number, Off and no endpoint. Read on a fresh connection");
        out.notes.push("writes in order: " + writes.join(", "));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
        if (writes.length) out.notes.push("writes in order: " + writes.join(", "));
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
