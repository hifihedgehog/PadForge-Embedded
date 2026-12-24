// Drives the Devices page's Details card (DevicesPage.xaml 2863-3034 at b09a9a31c) on
// a board, with tools/linux-probe's three test devices plugged in:
// uinput-mouse.c's PadForge Test Mouse, uinput-series.c's Xbox Series X
// Controller and uinput-joystick.c's PadForge Test Joystick. The settings
// are copied first and put back after. Its parts run one at a time, named
// by --set's phase, with the page acting as the focused window (cdp.py's
// cdpFocus).
//
// No value of a device leaves the board. From the script's first line
// the page's detail values are drawn invisible (visibility keeps their
// layout), and window.open, document.execCommand and
// navigator.clipboard.writeText answer from stubs, so nothing reaches a
// site or this computer's clipboard. The veil and the stubs stay through
// the end screenshot: the browser and its profile go when the run ends.
// The notes give yes or no, kinds and counts.
//
// Every phase picks its device's row with the real mouse, opens the fold
// by its line, and checks the card as drawn for the row: the title
// Details and the hint, which names Force Raw Joystick Mode while
// ShowInputModeSection holds (2867-2876), each row's key and whether it
// shows by PadForge's rule for it, each value against the row's member,
// Force Raw Joystick Mode while ShowInputModeSection holds, and Copy
// Details, Submit Device Mapping while ShowSubmitMapping holds, and
// Remove Device in the danger look with its tooltip. Then:
// - "copy", the default, on the mouse: Copy Details runs
//   CopyDossier_Click once, the text the page puts on the clipboard is
//   the dossier rebuilt from the row (xaml.cs 1131-1157, each line ending
//   in LF, which AppendLine writes on Linux), and the status line reads
//   Status_DossierCopied.
// - "raw" on the Series X pad: a press on the switch with the real mouse
//   writes ForceRawJoystickMode true and then runs HidingToggle_Click, in
//   that order, and the row and the switch read true. The row is left on
//   for the saved file to be read.
// - "raw-reset" on the pad, after "raw": the row's reset runs
//   ResetSelectedDeviceSettingCommand with ForceRawJoystickMode, and the
//   row and the switch read false.
// - "submit" on the joystick, which SDL reads as a joystick with no
//   gamepad mapping: a press on Submit Device Mapping with the real mouse
//   runs SubmitMapping_Click once, and the page opens the address
//   SubmitMapping_Click builds from the row (911-936) in a new tab with no
//   opener and no referrer. The note says whether the browser still held
//   the press's activation as the address came, which a browser needs to
//   open a tab.
// - "remove" on the joystick: Remove Device asks the shared confirm with
//   PadForge's words, Cancel removes nothing, and Remove runs
//   RemoveDevice once with the row, after which the row leaves the list,
//   nothing is selected (DevicesViewModel.cs 1272-1283) and the status
//   line reads Status_DeviceRemoved. The note says whether the joystick,
//   still plugged in, came back as a new row.
(async function () {
    "use strict";
    var veil = document.createElement("style");
    veil.textContent = ".dv-detail-value { visibility: hidden !important; }";
    document.head.appendChild(veil);
    var opened = [], copied = [];
    var ownExec = document.execCommand;
    window.open = function (url, target, features) {
        opened.push({ t: performance.now(), url: String(url), target: target, features: features,
            active: !!(navigator.userActivation && navigator.userActivation.isActive) });
        return null;
    };
    document.execCommand = function (command) {
        if (String(command).toLowerCase() !== "copy") return ownExec.apply(document, arguments);
        var sel = document.getSelection();
        copied.push({ t: performance.now(), via: "command", text: sel && sel.rangeCount ? sel.getRangeAt(0).toString() : null });
        return true;
    };
    var stubbed = true;
    if (navigator.clipboard) {
        try {
            Object.defineProperty(navigator.clipboard, "writeText", {
                configurable: true,
                value: function (text) {
                    copied.push({ t: performance.now(), via: "clipboard", text: String(text) });
                    return Promise.resolve();
                }
            });
        } catch (e) {
            stubbed = false;
        }
        stubbed = stubbed && navigator.clipboard.writeText.toString().indexOf("copied.push") >= 0;
    }

    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var phase = args.phase || "copy";
    var out = B.result("Views/DevicesPage.xaml");
    var startHash = location.hash, focused = false, asked = null, wrote = null, theFold = null;
    var HINT_SHORT = "IDs, path, capabilities";
    var HINT_LONG = "IDs, path, capabilities, Force Raw Joystick Mode";
    var FORCE_RAW = "Force Raw Joystick Mode (Bypass Gamepad Remapping)";
    var FORCE_RAW_TIP = "Read raw HID indices instead of SDL" + String.fromCharCode(0x2019) + "s gamepad mapping. Use when SDL misidentifies button/axis layout.";
    var REMOVE_TIP = "Remove this device and its settings";
    var KEYS = ["Product", "Type", "Capabilities", "VID:PID", "Link", "Battery", "Path", "Path",
        "Serial Number", "Firmware", "Revision", "App GUID", "SDL GUID", "Script ID"];
    var vm = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : v == null ? "" : String(v); }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function status() { var r = M.root(); return r && r.Main ? r.Main.StatusText : undefined; }
    function calls(command) { return asked.got.filter(function (g) { return g.command === command; }); }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    function fold() { return document.querySelector("#page-devices .dv-details > .fold-card"); }
    // The page's writes of some members (pad-kit.js, Source's set).
    function sets(props) {
        var own = M.set, got = [];
        M.set = function (obj, prop, value) {
            if (props.indexOf(prop) >= 0) got.push({ t: performance.now(), id: obj && obj.$id, prop: prop, value: value });
            return own.apply(this, arguments);
        };
        return { got: got, stop: function () { M.set = own; return got; } };
    }
    // Waits until an element has held still for 300 ms. The cards over
    // the Details card fill in as the box's facts for a new pick arrive,
    // and push it down after a press was aimed at it.
    async function settled(el, what) {
        var last = null, since = 0, until = Date.now() + 4000;
        for (;;) {
            var r = el.getBoundingClientRect(), at = [r.left, r.top, r.width, r.height].join(",");
            if (at !== last) {
                last = at;
                since = Date.now();
            } else if (Date.now() - since >= 300) return;
            if (Date.now() > until) throw new Error(what + " kept moving for 4 s");
            await B.sleep(50);
        }
    }
    // A press and release with the real mouse at the middle of an element,
    // once it holds still.
    async function press(el, what) {
        if (!el) throw new Error("no " + what);
        await settled(el, what);
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function deviceRow(name) {
        return list(vm.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === name;
        })[0] || null;
    }
    async function pick(row, what) {
        var el = rowElOf(row);
        if (!el) throw new Error("no row drawn for the " + what);
        await press(el.querySelector(".dv-namecell") || el, "the " + what + "'s row");
        await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, "the " + what + "'s pick");
    }
    async function openFold(what) {
        var f = await B.waitFor(function () { var x = fold(); return x && shown(x) ? x : null; }, 8000, "the Details card for the " + what);
        theFold = f;
        if (!f.classList.contains("expanded")) {
            await press(f.querySelector(".fold-line > .fold-head"), "the Details line");
            await B.waitFor(function () { return f.classList.contains("expanded"); }, 3000, "the Details fold to open");
        }
        return f;
    }

    // The link's words as drawn: the mark less a Bluetooth glyph, which
    // the page draws as a picture, then LinkText.
    function linkWords(row) {
        var mark = text(row.LinkMarkText);
        return { glyph: mark.codePointAt(0) === 0xE702, words: (mark.codePointAt(0) === 0xE702 ? mark.slice(1) : mark) + text(row.LinkText) };
    }

    // What differs between the card as drawn and the row, or null. It
    // names keys and states, never values.
    function problem(f, row, what) {
        var header = f.querySelector(".fold-line .fold-header"), hint = f.querySelector(".fold-line .fold-hint");
        if (!header || header.textContent !== "Details") return "the fold's title is not Details";
        var wantHint = row.ShowInputModeSection === true ? HINT_LONG : HINT_SHORT;
        if (!hint || hint.textContent !== wantHint) return "the hint is not " + (wantHint === HINT_LONG ? "the long one" : "the short one");
        var rows = Array.prototype.slice.call(f.querySelectorAll(".dv-details-stack > .dv-detail"));
        if (rows.length !== KEYS.length) return "the card has " + rows.length + " rows";
        for (var i = 0; i < rows.length; i++) {
            var k = rows[i].querySelector(".dv-detail-key");
            if (!k || k.textContent !== KEYS[i]) return "row " + i + "'s key is not " + KEYS[i];
        }
        var want = [true, true, true, row.HasVidPid === true, row.HasLink === true, row.HasBattery === true,
            !!text(row.HidHideInstancePath), !!text(row.DossierConnectionPath), !!text(row.SerialNumber),
            !!text(row.FirmwareVersion), !!text(row.ProductRevision), true, !!text(row.SdlGuid),
            window.BoxShell.outsidePrograms()]; // Script ID, where the box offers scripts
        for (var j = 0; j < rows.length; j++)
            if (shown(rows[j]) !== want[j]) return "the " + KEYS[j] + " row (" + j + ") is " + (shown(rows[j]) ? "shown" : "hidden");
        var v = rows.map(function (r) { return r.querySelector(".dv-detail-value"); });
        var caps = v[2].firstChild, paddle = v[2].querySelector(".dv-details-paddle");
        var link = linkWords(row);
        var sym = window.BoxShell.batterySymbol(text(row.BatteryGlyph));
        var checks = [
            ["Product", v[0].textContent === text(row.ProductName)],
            ["Type", v[1].textContent === text(row.DeviceType)],
            ["Capabilities", !!caps && caps.textContent === text(row.CapabilitiesSummary)],
            ["the paddle note", !!paddle && paddle.textContent === text(row.PaddleNote) && shown(paddle) === (row.HasPaddleNote === true)],
            ["VID:PID", v[3].textContent === text(row.VendorIdHex) + ":" + text(row.ProductIdHex)],
            ["Link", v[4].textContent === link.words && !!v[4].querySelector("svg") === link.glyph],
            ["Battery", v[5].textContent === text(row.BatteryGap) + text(row.BatteryText) + text(row.LineTail) && !!v[5].querySelector("svg") === !!sym],
            ["the first Path", v[6].textContent === text(row.HidHideInstancePath)],
            ["the second Path", v[7].textContent === text(row.DossierConnectionPath)],
            ["Serial Number", v[8].textContent === text(row.SerialNumber)],
            ["Firmware", v[9].textContent === text(row.FirmwareVersion)],
            ["Revision", v[10].textContent === text(row.ProductRevision)],
            ["App GUID", v[11].textContent === text(row.InstanceGuid)],
            ["SDL GUID", v[12].textContent === text(row.SdlGuid)],
            ["Script ID", !!text(row.ScriptId) && v[13].firstChild.textContent === text(row.ScriptId)]
        ];
        for (var c = 0; c < checks.length; c++) if (!checks[c][1]) return checks[c][0] + " differs from the row's member";
        var raw = f.querySelector(".dv-details-raw");
        if (!raw || shown(raw) !== (row.ShowInputModeSection === true)) return "Force Raw Joystick Mode is " + (shown(raw) ? "shown" : "hidden");
        var buttons = f.querySelectorAll(".dv-details-line > button");
        if (buttons.length !== 3) return "the card has " + buttons.length + " buttons on its last line";
        var words = ["Copy Details", "Submit Device Mapping", "Remove Device"];
        for (var b = 0; b < 3; b++) if (buttons[b].textContent !== words[b]) return "button " + b + " reads otherwise than " + words[b];
        if (!shown(buttons[0]) || buttons[0].disabled) return "Copy Details is hidden or disabled";
        if (shown(buttons[1]) !== (row.ShowSubmitMapping === true) || buttons[1].disabled) return "Submit Device Mapping is " + (shown(buttons[1]) ? "shown" : "hidden") + (buttons[1].disabled ? " and disabled" : "");
        if (!shown(buttons[2]) || buttons[2].disabled || !buttons[2].classList.contains("ember-destructive") || buttons[2].title !== REMOVE_TIP)
            return "Remove Device is hidden, disabled, out of the danger look or without its tooltip";
        return null;
    }

    // The card checked against the row, waited for while the box's facts
    // arrive.
    async function cardFor(row, what) {
        var f = await openFold(what);
        try {
            await B.waitFor(function () { return !problem(f, row, what); }, 5000, "the card to match the " + what + "'s row");
        } catch (e) {
            throw new Error("for the " + what + ": " + problem(f, row, what));
        }
        var buttons = f.querySelectorAll(".dv-details-line > button");
        return { el: f, copy: buttons[0], submit: buttons[1], remove: buttons[2] };
    }

    // The dossier as Dossier writes it (xaml.cs 1131-1157).
    function dossier(d) {
        var s = "";
        function line(t) { s += t + "\n"; }
        line("PRODUCT   " + text(d.ProductName));
        line("TYPE      " + text(d.DeviceType));
        line("CAPS      " + text(d.CapabilitiesSummary));
        line("APP GUID  " + text(d.InstanceGuid));
        if (text(d.SdlGuid)) line("SDL GUID  " + d.SdlGuid);
        if (text(d.HidHideInstancePath)) line("PATH      " + d.HidHideInstancePath);
        else if (text(d.DossierConnectionPath)) line("PATH      " + d.DossierConnectionPath);
        line("VID:PID   " + text(d.VendorIdHex) + ":" + text(d.ProductIdHex));
        var link = d.Link === "Bluetooth" ? "BT" : d.Link === "Usb" ? "USB" : d.Link === "Ps2" ? "PS/2" : d.Link === "I2c" ? "I2C" : null;
        if (link) line("LINK      " + link);
        if (text(d.SerialNumber)) line("SERIAL    " + d.SerialNumber);
        if (text(d.FirmwareVersion)) line("FIRMWARE  " + d.FirmwareVersion);
        if (text(d.ProductRevision)) line("REV       " + d.ProductRevision);
        if (d.HasBattery === true) line("BATT      " + text(d.BatteryText) + (d.BatteryCharging === true ? " CHG" : ""));
        return s;
    }
    // Where two dossiers part, by line and key, never by value.
    function parted(got, want) {
        var g = got.split("\n"), w = want.split("\n");
        for (var i = 0; i < Math.max(g.length, w.length); i++)
            if (g[i] !== w[i]) return "line " + i + " (" + (w[i] === undefined ? "none" : w[i].slice(0, 10).trim()) + " wanted, " + (g[i] === undefined ? "none" : g[i].slice(0, 10).trim()) + " got)";
        return "nowhere";
    }

    // Uri.EscapeDataString: all but RFC 3986's unreserved characters,
    // where encodeURIComponent keeps ! ' ( ) * as well.
    function esc(s) {
        return encodeURIComponent(s).replace(/[!'()*]/g, function (c) { return "%" + c.charCodeAt(0).toString(16).toUpperCase(); });
    }
    // The address SubmitMapping_Click builds (xaml.cs 916-936), in the box's
    // repository (PageOpen.Address).
    function issueAddress(d) {
        var u = "https://github.com/hifihedgehog/PadForge-Embedded/issues/new?template=device_mapping.yml"
            + "&title=" + esc("[Device Mapping] " + text(d.DeviceName))
            + "&device_name=" + esc(text(d.DeviceName))
            + "&vid=" + esc(text(d.VendorIdHex))
            + "&pid=" + esc(text(d.ProductIdHex))
            + "&axes=" + d.AxisCount + "&buttons=" + d.ButtonCount + "&hats=" + d.PovCount;
        if (text(d.SdlGuid)) u += "&sdl_guid=" + esc(d.SdlGuid);
        return u;
    }

    // The confirm's parts after a press on Remove Device.
    async function confirmShown(name) {
        var d = await B.waitFor(function () { var x = document.querySelector(".cf-dialog"); return shown(x) && x; }, 3000, "the confirm");
        var title = d.querySelector(".pr-dlg-title"), sub = d.querySelector(".pr-dlg-subtitle");
        var foot = Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot > button"));
        if (!title || title.textContent !== "Remove Device") throw new Error("the confirm's title is not Remove Device");
        if (!sub || sub.textContent !== name + " will be removed from the device list and its saved settings forgotten.")
            throw new Error("the line under the confirm's title is not Devices_RemoveConfirm_Format with the device's name");
        if (foot.length !== 2 || foot[0].textContent !== "Cancel" || foot[1].textContent !== "Remove" || !foot[1].classList.contains("ember-destructive"))
            throw new Error("the confirm's foot is not Cancel then Remove in the danger look");
        return { cancel: foot[0], act: foot[1] };
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        if (!stubbed) throw new Error("navigator.clipboard.writeText could not be stubbed");
        if (["copy", "raw", "raw-reset", "submit", "remove"].indexOf(phase) < 0) throw new Error("no phase " + phase);
        B.deadline(args.limitMs || 150000);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/devices";
        vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) ? r.Devices : null; }, 20000, "Root.Devices");
        await B.waitFor(function () { return deviceRow("PadForge Test Mouse") && deviceRow("Xbox Series X Controller") && deviceRow("PadForge Test Joystick"); }, 10000, "the three test devices in the list");
        asked = B.asks(["CopyDossier_Click", "SubmitMapping_Click", "HidingToggle_Click", "RemoveDevice", "ResetSelectedDeviceSettingCommand"]);
        wrote = sets(["ForceRawJoystickMode"]);

        if (phase === "copy") {
            var mouse = deviceRow("PadForge Test Mouse");
            if (mouse.ForceRawJoystickMode !== false) throw new Error("the mouse's row is read raw at the start");
            B.step("the mouse's card");
            await pick(mouse, "mouse");
            var c = await cardFor(mouse, "mouse");
            if (mouse.ShowInputModeSection === true || mouse.ShowSubmitMapping === true) throw new Error("a mouse's row shows Force Raw Joystick Mode or Submit Device Mapping");
            out.notes.push("the mouse's card drew its title, the short hint, the rows PadForge shows for it with their values, no Force Raw Joystick Mode, no Submit Device Mapping, and Copy Details and Remove Device");
            B.step("Copy Details");
            var before = copied.length;
            await press(c.copy, "Copy Details");
            await B.waitFor(function () { return copied.length > before; }, 8000, "the copied text");
            var runs = calls("CopyDossier_Click");
            if (runs.length !== 1 || runs[0].id !== vm.$id) throw new Error("Copy Details sent " + runs.length + " CopyDossier_Click");
            var got = copied[copied.length - 1], want = dossier(mouse);
            if (got.text !== want) throw new Error("the copied text parts from the rebuilt dossier at " + parted(text(got.text), want));
            await B.waitFor(function () { return status() === "Device info copied to clipboard."; }, 4000, "the status line to read Status_DossierCopied");
            if (calls("RemoveDevice").length || calls("HidingToggle_Click").length || opened.length) throw new Error("Copy Details ran more than its call");
            out.records.push({ line: 3020, check: "Copy Details ran CopyDossier_Click once, and the text the page put on the clipboard was the dossier rebuilt from the mouse's row line for line, each line ending in LF, and the status line read Status_DossierCopied" });
            out.notes.push("Copy Details put " + (want.split("\n").length - 1) + " lines on the clipboard through " + got.via + ", equal to the rebuilt dossier, and the status line read Device info copied to clipboard.");
        } else if (phase === "raw" || phase === "raw-reset") {
            var pad = deviceRow("Xbox Series X Controller");
            if (phase === "raw" && pad.ForceRawJoystickMode !== false) throw new Error("the pad is read raw at the start: run phase raw where it is not");
            if (phase === "raw-reset" && pad.ForceRawJoystickMode !== true) throw new Error("the pad is not read raw at the start: run phase raw-reset after phase raw");
            B.step("the pad's card");
            await pick(pad, "pad");
            var c2 = await cardFor(pad, "pad");
            if (pad.ShowInputModeSection !== true) throw new Error("the pad's row has ShowInputModeSection " + pad.ShowInputModeSection);
            var line = c2.el.querySelector(".dv-details-raw > .setting-row");
            var label = line && line.querySelector(".dv-settings-label");
            var sw = line && line.querySelector("label.switch-check-box.dv-details-switch");
            var input = sw && sw.querySelector("input");
            var reset = line && line.querySelector('.quiet-reset[data-ui="SettingResetButton"]');
            if (!label || label.textContent !== FORCE_RAW || label.title !== FORCE_RAW_TIP) throw new Error("the row's label or its tooltip is not PadForge's");
            if (!sw || sw.title !== FORCE_RAW_TIP || !input || input.getAttribute("aria-label") !== FORCE_RAW) throw new Error("the switch's tooltip or name is not PadForge's");
            if (!reset || reset.getAttribute("data-setting-label") !== FORCE_RAW) throw new Error("the row's reset is missing or unnamed");
            if (input.checked !== (pad.ForceRawJoystickMode === true)) throw new Error("the switch does not show the row's ForceRawJoystickMode");
            if (phase === "raw") {
                B.step("the switch");
                await press(sw, "the Force Raw Joystick Mode switch");
                await B.waitFor(function () { return pad.ForceRawJoystickMode === true && input.checked; }, 8000, "the pad's ForceRawJoystickMode to read true");
                await B.sleep(600);
                var w = wrote.got, toggles = calls("HidingToggle_Click");
                if (w.length !== 1 || w[0].id !== pad.$id || w[0].value !== true) throw new Error("the press sent " + w.length + " writes of ForceRawJoystickMode");
                if (toggles.length !== 1 || toggles[0].id !== vm.$id) throw new Error("the press sent " + toggles.length + " HidingToggle_Click");
                if (!(w[0].t <= toggles[0].t)) throw new Error("HidingToggle_Click went before the write");
                if (!input.checked || pad.ShowInputModeSection !== true) throw new Error("the switch or the row turned back after the press");
                out.records.push({ line: 3004, check: "a press on Force Raw Joystick Mode's switch wrote ForceRawJoystickMode true to the pad's row and then ran HidingToggle_Click, which saves the row, and the row and the switch read true" });
                out.notes.push("the pad's card drew the long hint and Force Raw Joystick Mode with PadForge's label, tooltip and reset, and a press on the switch wrote true and then ran HidingToggle_Click once, left on for the saved file");
            } else {
                B.step("the row's reset");
                B.click(reset, "the row's reset");
                await B.waitFor(function () { return pad.ForceRawJoystickMode === false && !input.checked; }, 8000, "the pad's ForceRawJoystickMode to read false");
                var resets = calls("ResetSelectedDeviceSettingCommand");
                if (resets.length !== 1 || resets[0].id !== vm.$id || resets[0].arg !== "ForceRawJoystickMode") throw new Error("the reset sent " + resets.length + " ResetSelectedDeviceSettingCommand");
                if (wrote.got.length) throw new Error("the reset wrote ForceRawJoystickMode from the page");
                out.records.push({ line: 3004, check: "a press on Force Raw Joystick Mode's switch wrote ForceRawJoystickMode true to the pad's row and then ran HidingToggle_Click, which saves the row (phase raw, which this phase follows), and the row's reset ran ResetSelectedDeviceSettingCommand with ForceRawJoystickMode, after which the pad's row and the switch read false" });
                out.notes.push("the row's reset took the pad's ForceRawJoystickMode back to false");
            }
        } else if (phase === "submit") {
            var stick = deviceRow("PadForge Test Joystick");
            if (stick.ShowSubmitMapping !== true) throw new Error("the joystick's row has ShowSubmitMapping " + stick.ShowSubmitMapping);
            B.step("the joystick's card");
            await pick(stick, "joystick");
            var c3 = await cardFor(stick, "joystick");
            out.notes.push("the joystick's card drew Submit Device Mapping, and Force Raw Joystick Mode " + (stick.ShowInputModeSection === true ? "shown" : "hidden") + " (IsGamepad " + (stick.IsGamepad === true) + ")");
            B.step("Submit Device Mapping");
            var opens = opened.length;
            await press(c3.submit, "Submit Device Mapping");
            await B.waitFor(function () { return opened.length > opens; }, 8000, "the address to open");
            var submits = calls("SubmitMapping_Click");
            if (submits.length !== 1 || submits[0].id !== vm.$id) throw new Error("the press sent " + submits.length + " SubmitMapping_Click");
            var o = opened[opened.length - 1];
            if (o.url !== issueAddress(stick)) throw new Error("the address opened differs from the one SubmitMapping_Click builds");
            if (o.target !== "_blank" || o.features !== "noopener,noreferrer") throw new Error("the address opened elsewhere than a new tab with no opener and no referrer");
            if (opened.length !== opens + 1) throw new Error("the press opened " + (opened.length - opens) + " addresses");
            out.records.push({ line: 3023, check: "Submit Device Mapping ran SubmitMapping_Click once, and the page opened the address SubmitMapping_Click builds from the joystick's row in a new tab with no opener and no referrer" });
            out.notes.push("the address opened equals the one rebuilt from the row (" + o.url.split("&").length + " parts, sdl_guid " + (text(stick.SdlGuid) ? "present" : "absent") + "), and the browser " + (o.active ? "still held" : "no longer held") + " the press's activation as it came");
        } else {
            var gone = deviceRow("PadForge Test Joystick");
            B.step("the joystick's card");
            await pick(gone, "joystick");
            var c4 = await cardFor(gone, "joystick");
            B.step("Remove Device, then Cancel");
            await press(c4.remove, "Remove Device");
            var q1 = await confirmShown(text(gone.DeviceName));
            B.click(q1.cancel, "Cancel");
            await B.waitFor(function () { return !document.querySelector(".cf-dialog"); }, 3000, "the confirm to go after Cancel");
            await B.sleep(400);
            if (calls("RemoveDevice").length || list(vm.Devices).indexOf(gone) < 0) throw new Error("Cancel removed the joystick");
            B.step("Remove Device, then Remove");
            await press(c4.remove, "Remove Device");
            var q2 = await confirmShown(text(gone.DeviceName));
            B.click(q2.act, "Remove");
            await B.waitFor(function () { return list(vm.Devices).indexOf(gone) < 0; }, 8000, "the joystick's row to leave the list");
            var removes = calls("RemoveDevice");
            if (removes.length !== 1 || removes[0].id !== vm.$id || removes[0].arg !== gone) throw new Error("Remove sent " + removes.length + " RemoveDevice");
            await B.waitFor(function () { return vm.SelectedDevice == null && status() === "Device removed."; }, 4000, "nothing selected and the status line to read Status_DeviceRemoved");
            out.records.push({ line: 3027, check: "Remove Device asked the shared confirm with PadForge's words, Cancel removed nothing, and Remove ran RemoveDevice once with the joystick's row, which left the list, nothing stayed selected, and the status line read Status_DeviceRemoved" });
            var back = await B.waitFor(function () {
                var r = deviceRow("PadForge Test Joystick");
                return r && r !== gone ? r : null;
            }, 15000, "the joystick to come back").catch(function () { return null; });
            out.notes.push("Cancel removed nothing, Remove took the joystick's row out of the list with nothing selected after, the status line read Device removed., and the joystick, still plugged in, " + (back ? "came back as a new row" : "did not come back within 15 s"));
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (wrote) wrote.stop();
            if (asked) asked.stop();
            if (theFold && theFold.boxFold) theFold.boxFold.expand(false);
            if (window.BoxUI && window.BoxUI.CardFoldState) window.BoxUI.CardFoldState.set("Devices.Details", false);
            if (focused) await B.focusPage(false);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
