// Drives the Devices page's card for several picked devices (BatchCard,
// DevicesPage.xaml 3040-3237) on a board, with tools/linux-probe's three
// test devices plugged in: uinput-mouse.c's PadForge Test Mouse,
// uinput-series.c's Xbox Series X Controller and uinput-joystick.c's
// PadForge Test Joystick. The settings are copied first and put back after.
// Its parts run one at a time, named by --set's phase, with the page
// acting as the focused window (cdp.py's cdpFocus). Rows are picked with
// the real mouse, a click for the first and Ctrl clicks after it, and
// the pick keeps the lists' order whatever the clicks' order
// (DeviceList_SelectionChanged, xaml.cs 196-235).
//
// No value of a device leaves the board. As in devices-details.js the
// Details card's values are drawn invisible, and window.open,
// document.execCommand and navigator.clipboard.writeText answer from
// stubs, which stay through the end screenshot. The notes give yes or
// no, kinds and counts.
//
// Each phase checks the card as drawn for the pick against the view
// model's members and PadForge's own rules for them
// (DevicesViewModel.Pick.cs 37-132): the card shows in place of the
// device's own cards, BatchTitle with the count, BatchKinds as the
// distinct types of the picked rows, the first four rows by name with
// their kinds, "and N more" past four, up to three tiles each at X
// (k - mid) * 16 and Y -(k - mid) * 12 with Z n - k and the first in
// front, the chips while a controller exists, Hide from List while a
// picked row is listed, Show in List while one is hidden, then Copy
// Details and Remove Devices in the danger look. Then:
// - "card", the default: two rows picked, then three, then five where the
//   main list shows five, the stage's and the buttons' sizes, and Copy
//   Details, which runs CopyDossier_Click once and puts every picked
//   device's dossier on the clipboard, one after another (xaml.cs
//   1109-1129).
// - "chips" on a box with no controller: two Xbox controllers made as
//   Add a Controller makes them, then a chip pressed with two rows picked
//   puts both on its controller and fills, a third row picked makes it
//   partly (the ember edge and words), a press puts all three on, and a
//   press takes all three off (Pick.cs 217-226). The controllers go at
//   the end, whatever happened.
// - "hide": Hide from List moves the two picked rows to the Hidden fold
//   and lets go of the pick (Pick.cs 249-257), and Show in List, with the
//   two picked in the fold, moves them back.
// - "remove": Remove Devices asks the shared confirm once with the count
//   (xaml.cs 591-603), Cancel removes nothing, and Remove sends the box's
//   RemoveDevices once with the picked rows in the pick's order, which
//   runs RemoveRows once with all of them as the handler does
//   (PageRoot.cs). The note says whether the devices, still plugged in,
//   came back as new rows.
// - "stacked": with the page narrowed by a style the run adds, as a
//   narrow window would narrow it, and the body cut short so the panel
//   starts out of its view, a click that picks a row brings the device's
//   own card into view, a Ctrl click that adds a row brings the batch
//   card, and a Ctrl click that takes a row out brings nothing. An arrow
//   from one of two picked rows onto the other picks that one alone and
//   brings its own card (xaml.cs 211 and 217-234). Each is waited for
//   until the box has answered.
(async function () {
    "use strict";
    var veil = document.createElement("style");
    veil.textContent = ".dv-detail-value { visibility: hidden !important; }";
    document.head.appendChild(veil);
    var opened = [], copied = [];
    var ownExec = document.execCommand;
    window.open = function (url, target, features) {
        opened.push({ url: String(url), target: target, features: features });
        return null;
    };
    document.execCommand = function (command) {
        if (String(command).toLowerCase() !== "copy") return ownExec.apply(document, arguments);
        var sel = document.getSelection();
        copied.push({ via: "command", text: sel && sel.rangeCount ? sel.getRangeAt(0).toString() : null });
        return true;
    };
    var stubbed = true;
    if (navigator.clipboard) {
        try {
            Object.defineProperty(navigator.clipboard, "writeText", {
                configurable: true,
                value: function (text) {
                    copied.push({ via: "clipboard", text: String(text) });
                    return Promise.resolve();
                }
            });
        } catch (e) {
            stubbed = false;
        }
        stubbed = stubbed && navigator.clipboard.writeText.toString().indexOf("copied.push") >= 0;
    }

    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var phase = args.phase || "card";
    var out = B.result("Views/DevicesPage.xaml");
    var startHash = location.hash, focused = false, asked = null, made = [], squeeze = null, hiddenFold = null;
    var HIDE_TIP = "Moves to the Hidden fold at the end of the list. A hidden device keeps working for its controllers, macros, scripts and recordings.";
    var COPIED = "Device info copied to clipboard.";
    var vm = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : v == null ? "" : String(v); }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function status() { var r = M.root(); return r && r.Main ? r.Main.StatusText : undefined; }
    function calls(command) { return asked.got.filter(function (g) { return g.command === command; }); }
    function rowEls() { return Array.prototype.slice.call(document.querySelectorAll("#page-devices .dv-row")); }
    function rowElOf(row) {
        var rows = rowEls();
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    function card() { return document.querySelector("#page-devices .dv-batch"); }
    function picked() { return list(vm.PickedDevices); }
    function samePick(rows) {
        var p = picked();
        return p.length === rows.length && rows.every(function (r, i) { return p[i] === r; });
    }
    function sameSet(a, b) { return a.length === b.length && a.every(function (r) { return b.indexOf(r) >= 0; }); }
    // The rows in the lists' order: the order their rows stand in on the
    // page, the main list, then Not Connected, then Hidden (devices.js,
    // listCard).
    function inListOrder(rows) {
        var els = rowEls();
        function at(row) { for (var i = 0; i < els.length; i++) if (els[i].boxRowView && els[i].boxRowView.row === row) return i; return -1; }
        return rows.slice().sort(function (a, b) { return at(a) - at(b); });
    }
    // A color as the browser computes it, for comparing a computed style
    // with a brush of the page.
    function colorOf(brush) {
        var e = document.createElement("span");
        e.style.color = "var(" + brush + ")";
        document.body.appendChild(e);
        var c = getComputedStyle(e).color;
        e.remove();
        return c;
    }
    // Whether the controller's MappedDevices holds the device.
    function uses(pad, row) {
        var p = S.padOf(pad);
        return !!p && list(p.MappedDevices).some(function (d) { return d && String(d.InstanceGuid) === String(row.InstanceGuid); });
    }
    // Waits until an element has held still for 300 ms.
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
    // A press and release with the real mouse at the middle of an element
    // once it holds still, with Ctrl held when ctrl is true. o goes to the
    // kit's reachable: noScroll leaves the page where it stands.
    async function press(el, what, ctrl, o) {
        if (!el) throw new Error("no " + what);
        await settled(el, what);
        B.reachable(el, what, o);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2, mods = ctrl ? 2 : 0;
        await B.mouse("mouseMoved", x, y, 0, mods);
        await B.mouse("mousePressed", x, y, 1, mods);
        await B.mouse("mouseReleased", x, y, 0, mods);
    }
    function deviceRow(name) {
        return list(vm.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === name;
        })[0] || null;
    }
    function nameCell(row, what) {
        var el = rowElOf(row);
        if (!el) throw new Error("no row drawn for " + what);
        return el.querySelector(".dv-namecell") || el;
    }
    // A click on the first row, then a Ctrl click on each next one, each
    // waited for until the box's pick holds the rows so far. The pick it
    // ends with, which must be the rows in the lists' order.
    async function pickRows(rows, what) {
        for (var i = 0; i < rows.length; i++) {
            await press(nameCell(rows[i], what + " " + i), what + " " + i + "'s row", i > 0);
            var want = rows.slice(0, i + 1);
            await B.waitFor(function () { return sameSet(picked(), want); }, 8000, "the pick of " + (i + 1) + " rows");
        }
        var order = inListOrder(rows);
        if (!samePick(order)) throw new Error("the pick of " + what + " is not in the lists' order");
        return order;
    }

    // What differs between the card as drawn and the pick, given in its
    // order, or null. It names parts and counts, never values.
    function problem(rows) {
        var n = rows.length, c = card();
        if (!samePick(rows)) return "the box's pick is not the rows picked";
        if (vm.IsBatch !== true || vm.PickedCount !== n) return "IsBatch or PickedCount does not follow the pick";
        if (!shown(c)) return "the card is hidden";
        if (shown(document.querySelector("#page-devices .dv-selected"))) return "the selected device's cards show beside it";
        if (shown(document.querySelector("#page-devices .dv-empty"))) return "the hint for no pick shows";
        var heading = c.querySelector(".dv-idbody > h2.dv-heading");
        if (!heading || heading.textContent !== text(vm.BatchTitle) || vm.BatchTitle !== n + " devices selected") return "the heading is not BatchTitle with the count";
        var kinds = [];
        rows.forEach(function (r) { if (text(r.DeviceType) && kinds.indexOf(r.DeviceType) < 0) kinds.push(r.DeviceType); });
        var k = c.querySelector(".dv-batch-kinds");
        if (!k || !shown(k) || k.textContent !== text(vm.BatchKinds) || vm.BatchKinds !== kinds.join(", ")) return "the kinds are not BatchKinds as Pick.cs 90-91 joins them";
        var names = c.querySelectorAll(".dv-batch-names > .dv-batch-name");
        if (names.length !== Math.min(4, n)) return "the card names " + names.length + " devices";
        for (var i = 0; i < names.length; i++) {
            var r = rows[i], t = names[i].querySelector(".dv-batch-nametext"), icon = names[i].querySelector("svg.kind-icon");
            if (!shown(names[i])) return "name " + i + " is hidden";
            if (!t || t.textContent !== text(r.DeviceName) || t.title !== text(r.DeviceName)) return "name " + i + " or its tooltip is not its row's DeviceName";
            if (!icon || (icon.getAttribute("data-glyph") || "") !== text(r.KindGlyph) || (icon.getAttribute("data-kind") || "") !== text(r.DeviceTypeKey)) return "name " + i + "'s kind is not its row's";
        }
        var more = c.querySelector(".dv-batch-more");
        if (shown(more) !== (n > 4) || (n > 4 && (more.textContent !== "and " + (n - 4) + " more" || more.textContent !== text(vm.BatchMore)))) return "the line of how many more is " + (shown(more) ? "shown" : "hidden") + " or reads otherwise";
        var tiles = c.querySelectorAll(".dv-batch-stack > .dv-batch-tile"), m = Math.min(3, n), mid = (m - 1) / 2;
        if (tiles.length !== m) return "the stage holds " + tiles.length + " tiles";
        for (var j = 0; j < m; j++) {
            var x = (j - mid) * 16, y = -(j - mid) * 12, ti = tiles[j], ic = ti.querySelector("svg.kind-icon");
            if (ti.style.transform !== "translate(" + x + "px, " + y + "px)" || ti.style.zIndex !== String(m - j)) return "tile " + j + " stands otherwise than Pick.cs 116 places it";
            if (ti.classList.contains("front") !== (j === 0)) return "tile " + j + " is " + (j ? "" : "not ") + "the front one";
            if (!ic || (ic.getAttribute("data-glyph") || "") !== text(rows[j].KindGlyph) || (ic.getAttribute("data-kind") || "") !== text(rows[j].DeviceTypeKey)) return "tile " + j + "'s kind is not its row's";
        }
        var chips = c.querySelector(".dv-chips");
        if (shown(chips) !== (vm.HasBatchSlots === true)) return "Used By is " + (shown(chips) ? "shown" : "hidden");
        if (vm.HasBatchSlots === true) {
            var items = list(vm.BatchSlotItems), bs = chips.querySelectorAll(".dv-chipitem > .dv-chip");
            if (bs.length !== items.length) return "Used By holds " + bs.length + " chips";
            for (var q = 0; q < bs.length; q++) {
                if (bs[q].textContent !== text(items[q].Label) || bs[q].getAttribute("aria-label") !== text(items[q].Label)) return "chip " + q + " is not its controller's";
                if (bs[q].classList.contains("partly") !== (items[q].IsPartly === true)) return "chip " + q + "'s ember edge does not follow IsPartly";
                if (bs[q].disabled) return "chip " + q + " is disabled";
            }
        }
        var hide = c.querySelector(".dv-batch-actions > .dv-batch-hide"), show = c.querySelector(".dv-batch-actions > .dv-batch-show");
        if (!hide || hide.textContent !== "Hide from List" || hide.title !== HIDE_TIP || !hide.querySelector("svg")) return "Hide from List is not PadForge's";
        if (!show || show.textContent !== "Show in List" || show.title || !show.querySelector("svg")) return "Show in List is not PadForge's";
        if (shown(hide) !== rows.some(function (r) { return r.IsHiddenFromList !== true; })) return "Hide from List is " + (shown(hide) ? "shown" : "hidden");
        if (shown(show) !== rows.some(function (r) { return r.IsHiddenFromList === true; })) return "Show in List is " + (shown(show) ? "shown" : "hidden");
        var line = c.querySelectorAll(".dv-batch-line > button");
        if (line.length !== 2 || line[0].textContent !== "Copy Details" || line[1].textContent !== "Remove Devices") return "the last line is not Copy Details and Remove Devices";
        if (!shown(line[0]) || line[0].disabled || !shown(line[1]) || line[1].disabled) return "Copy Details or Remove Devices is hidden or disabled";
        if (!line[1].classList.contains("ember-destructive") || line[1].title) return "Remove Devices is out of the danger look or has a tooltip";
        return null;
    }

    async function cardFor(rows, what) {
        try {
            await B.waitFor(function () { return !problem(rows); }, 6000, "the card to match " + what);
        } catch (e) {
            throw new Error("for " + what + ": " + problem(rows));
        }
        return card();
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
    // Where two texts part, by line and key, never by value.
    function parted(got, want) {
        var g = got.split("\n"), w = want.split("\n");
        for (var i = 0; i < Math.max(g.length, w.length); i++)
            if (g[i] !== w[i]) return "line " + i + " (" + (w[i] === undefined ? "none" : w[i].slice(0, 10).trim()) + " wanted, " + (g[i] === undefined ? "none" : g[i].slice(0, 10).trim()) + " got)";
        return "nowhere";
    }

    // The confirm's parts after a press on Remove Devices.
    async function confirmShown(n) {
        var d = await B.waitFor(function () { var x = document.querySelector(".cf-dialog"); return shown(x) && x; }, 3000, "the confirm");
        var title = d.querySelector(".pr-dlg-title"), sub = d.querySelector(".pr-dlg-subtitle");
        var foot = Array.prototype.slice.call(d.querySelectorAll(".pr-dlg-foot > button"));
        if (!title || title.textContent !== "Remove Devices") throw new Error("the confirm's title is not Remove Devices");
        if (!sub || sub.textContent !== n + " devices will be removed from the device list and their saved settings forgotten.")
            throw new Error("the line under the confirm's title is not Devices_RemoveDevicesConfirm_Format with the count");
        if (foot.length !== 2 || foot[0].textContent !== "Cancel" || foot[1].textContent !== "Remove" || !foot[1].classList.contains("ember-destructive"))
            throw new Error("the confirm's foot is not Cancel then Remove in the danger look");
        return { cancel: foot[0], act: foot[1] };
    }

    function rect(el) { var r = el.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; }
    function round2(v) { return Math.round(v * 100) / 100; }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        if (!stubbed) throw new Error("navigator.clipboard.writeText could not be stubbed");
        if (["card", "chips", "hide", "remove", "stacked"].indexOf(phase) < 0) throw new Error("no phase " + phase);
        B.deadline(args.limitMs || 150000);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/devices";
        vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) ? r.Devices : null; }, 20000, "Root.Devices");
        await B.waitFor(function () { return deviceRow("PadForge Test Mouse") && deviceRow("Xbox Series X Controller") && deviceRow("PadForge Test Joystick"); }, 10000, "the three test devices in the list");
        var mouse = deviceRow("PadForge Test Mouse"), pad = deviceRow("Xbox Series X Controller"), stick = deviceRow("PadForge Test Joystick");
        await B.waitFor(function () { return rowElOf(mouse) && rowElOf(pad) && rowElOf(stick); }, 10000, "the three rows drawn");
        asked = B.asks(["SetPicked", "CopyDossier_Click", "BatchToggleSlotCommand", "HideFromListCommand", "ShowInListCommand", "RemoveDevice", "RemoveDevices"]);

        if (phase === "card") {
            B.step("two rows");
            var two = await pickRows([mouse, pad], "two rows");
            var c = await cardFor(two, "two rows");
            var st = rect(c.querySelector(".dv-stage")), front = rect(c.querySelector(".dv-batch-tile.front"));
            var body = rect(c.querySelector(".dv-idbody")), hide = rect(c.querySelector(".dv-batch-hide"));
            var line = c.querySelectorAll(".dv-batch-line > button"), cp = rect(line[0]), rm = rect(line[1]);
            out.notes.push("two rows: the card drew the count, " + vm.BatchKinds.split(", ").length + " kinds, two names, no more line, two tiles, Used By "
                + (vm.HasBatchSlots === true ? "shown" : "hidden") + ", Hide from List and no Show in List. The stage is " + round2(st.w) + " by " + round2(st.h)
                + ", the front tile " + round2(front.w) + " by " + round2(front.h) + " with its middle " + round2(front.l + front.w / 2 - (st.l + st.w / 2)) + " across and "
                + round2(front.t + front.h / 2 - (st.t + st.h / 2)) + " down from the stage's, Hide from List " + round2(hide.w) + " by " + round2(hide.h)
                + " in a body " + round2(body.w) + " wide, Copy Details " + round2(cp.w) + " by " + round2(cp.h) + " and Remove Devices " + round2(rm.w) + " by "
                + round2(rm.h) + (Math.abs(cp.t - rm.t) < 1 ? " on one line" : " on two lines"));
            B.step("three rows");
            var three = await pickRows([mouse, pad, stick], "three rows");
            await cardFor(three, "three rows");
            out.notes.push("three rows: the card drew the count, three names and three tiles, the first in front at the lower left");
            // Five rows where the main list shows two more.
            var more = list(vm.Devices).filter(function (r) {
                if (!r || [mouse, pad, stick].indexOf(r) >= 0) return false;
                var el = rowElOf(r);
                return !!el && el.getClientRects().length > 0;
            }).slice(0, 2), fiveDone = false;
            if (more.length === 2) {
                B.step("five rows");
                for (var i = 0; i < 2; i++) {
                    await press(nameCell(more[i], "row " + (3 + i)), "row " + (3 + i), true);
                    await B.waitFor(function () { return picked().length === 4 + i; }, 8000, "the pick of " + (4 + i) + " rows");
                }
                var five = inListOrder([mouse, pad, stick].concat(more));
                if (!samePick(five)) throw new Error("the pick of five rows is not in the lists' order");
                await cardFor(five, "five rows");
                out.notes.push("five rows: the card named four and drew and 1 more, with three tiles");
                fiveDone = true;
            } else {
                out.notes.push("five rows were not picked: the main list shows " + (3 + more.length) + " devices, so the line of how many more did not show");
            }
            B.step("Copy Details");
            var now = picked().slice(), before = copied.length, statusBefore = status() === COPIED;
            await press(card().querySelector(".dv-batch-line > button"), "Copy Details");
            await B.waitFor(function () { return copied.length > before; }, 8000, "the copied text");
            var runs = calls("CopyDossier_Click");
            if (runs.length !== 1 || runs[0].id !== vm.$id) throw new Error("Copy Details sent " + runs.length + " CopyDossier_Click");
            var got = copied[copied.length - 1], want = now.map(dossier).join("\n");
            if (got.text !== want) throw new Error("the copied text parts from the rebuilt dossiers at " + parted(text(got.text), want));
            await B.waitFor(function () { return status() === COPIED; }, 4000, "the status line to read Status_DossierCopied");
            if (calls("RemoveDevice").length || calls("RemoveDevices").length || calls("HideFromListCommand").length || opened.length) throw new Error("Copy Details ran more than its call");
            out.records.push({ line: 3097, check: "with two, three" + (fiveDone ? " and five" : "") + " rows picked by a click and Ctrl clicks, the card for several devices showed in place of the device's own cards with BatchTitle, BatchKinds, the first " + (fiveDone ? "four" : "three") + " rows by name with their kinds" + (fiveDone ? ", the line of how many more past four" : "") + ", up to three tiles placed and stacked as BatchStack places them, Hide from List, Copy Details and Remove Devices" });
            out.records.push({ line: 3223, check: "Copy Details on the card for several devices ran CopyDossier_Click once, and the text the page put on the clipboard was every picked device's dossier rebuilt from its row, in the pick's order with a blank line between them, and the status line read Status_DossierCopied" });
            out.notes.push("Copy Details put " + now.length + " dossiers, " + (want.split("\n").length - 1) + " lines, on the clipboard through " + got.via
                + ", equal to the rebuilt ones, and the status line read Status_DossierCopied" + (statusBefore ? ", as it already did before the press" : ""));
        } else if (phase === "chips") {
            if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
            for (var t = 0; t < 2; t++) {
                B.step("making controller " + (t + 1));
                M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
                await B.waitFor(function () { return S.navItems().length === t + 1; }, 10000, "controller " + (t + 1) + " in the sidebar");
            }
            made = S.navItems().map(function (nv) { return nv.PadIndex; });
            var slot = made[0], other = made[1];
            await B.sleep(800);
            location.hash = "#/devices";
            await B.waitFor(function () { return rowElOf(mouse) && rowElOf(pad) && rowElOf(stick); }, 10000, "the three rows drawn again");
            if (uses(slot, mouse) || uses(slot, pad) || uses(slot, stick) || uses(other, mouse) || uses(other, pad) || uses(other, stick))
                throw new Error("a new controller holds a test device before any press");
            B.step("two rows");
            var pair = await pickRows([mouse, pad], "two rows");
            await B.waitFor(function () { return vm.HasBatchSlots === true && list(vm.BatchSlotItems).length === 2; }, 8000, "two chips");
            await cardFor(pair, "two rows with two controllers");
            var chipOf = function (padIndex) {
                var items = list(vm.BatchSlotItems), els = card().querySelectorAll(".dv-chips .dv-chipitem > .dv-chip");
                for (var q = 0; q < items.length; q++) if (items[q].PadIndex === padIndex) return { item: items[q], el: els[q] };
                return null;
            };
            // The chip as drawn, waited for, since the page draws a change
            // at its next frame: filled or empty, partly or not, and the
            // pressed state a screen reader hears.
            var chipLooks = async function (padIndex, checked, partly, what) {
                function drawn() {
                    var x = chipOf(padIndex);
                    return !!x && !!x.el && x.el.classList.contains("checked") === checked && x.el.classList.contains("partly") === partly
                        && x.el.getAttribute("aria-pressed") === (checked ? "true" : "false");
                }
                try {
                    await B.waitFor(drawn, 3000, what);
                } catch (e) {
                    var x = chipOf(padIndex);
                    throw new Error(what + ": the chip is drawn " + (x && x.el ? (x.el.classList.contains("checked") ? "filled" : "empty")
                        + (x.el.classList.contains("partly") ? " and partly" : "") + " with aria-pressed " + x.el.getAttribute("aria-pressed") : "nowhere")
                        + ", its item has IsAssigned " + (x && x.item.IsAssigned) + " and IsPartly " + (x && x.item.IsPartly));
                }
                return chipOf(padIndex);
            };
            var a = chipOf(slot);
            if (!a || !a.el || a.item.IsAssigned || a.item.IsPartly) throw new Error("a new controller's item is assigned or partly");
            a = await chipLooks(slot, false, false, "a new controller's chip, empty");
            var ember = colorOf("--EmberBrush"), emberText = colorOf("--EmberTextBrush"), lift = colorOf("--SteelLiftBrush");
            B.step("the chip with two rows");
            await press(a.el, "the first chip");
            await B.waitFor(function () { var x = chipOf(slot); return x && x.item.IsAssigned === true; }, 8000, "the chip's IsAssigned");
            var tog = calls("BatchToggleSlotCommand");
            if (tog.length !== 1 || tog[0].id !== vm.$id || tog[0].arg !== slot) throw new Error("the press sent " + tog.length + " BatchToggleSlotCommand");
            await B.waitFor(function () { return uses(slot, mouse) && uses(slot, pad); }, 8000, "both devices on the controller");
            if (uses(other, mouse) || uses(other, pad) || uses(slot, stick)) throw new Error("the press put a device on another controller, or the third device on this one");
            a = await chipLooks(slot, true, false, "the chip of a controller both picked devices are on, filled");
            B.step("a third row");
            await press(nameCell(stick, "the joystick"), "the joystick's row", true);
            await B.waitFor(function () { return sameSet(picked(), [mouse, pad, stick]); }, 8000, "the pick of three rows");
            var trio = inListOrder([mouse, pad, stick]);
            await B.waitFor(function () { var x = chipOf(slot); return x && x.item.IsPartly === true; }, 8000, "the chip's IsPartly");
            await cardFor(trio, "three rows, two on the controller");
            a = await chipLooks(slot, false, true, "the chip of a controller two of three picked devices are on, partly");
            var cs = getComputedStyle(a.el);
            if (cs.borderTopColor !== ember || cs.color !== emberText) throw new Error("the partly chip's edge or words are not ember");
            // Under the pointer its fill lifts and its edge stays ember.
            var ar = a.el.getBoundingClientRect();
            await B.mouse("mouseMoved", ar.left + ar.width / 2, ar.top + ar.height / 2, 0);
            await B.sleep(150);
            cs = getComputedStyle(a.el);
            if (cs.backgroundColor !== lift || cs.borderTopColor !== ember) throw new Error("under the pointer the partly chip's fill or edge is not PadForge's");
            B.step("the partly chip");
            await press(a.el, "the partly chip");
            await B.waitFor(function () { var x = chipOf(slot); return x && x.item.IsAssigned === true && x.item.IsPartly !== true; }, 8000, "the chip to fill");
            await B.waitFor(function () { return uses(slot, mouse) && uses(slot, pad) && uses(slot, stick); }, 8000, "all three devices on the controller");
            tog = calls("BatchToggleSlotCommand");
            if (tog.length !== 2 || tog[1].arg !== slot) throw new Error("the presses sent " + tog.length + " BatchToggleSlotCommand");
            a = await chipLooks(slot, true, false, "the chip once all three are on, filled");
            // A lit chip takes its devices off, so it asks first, as the X on
            // the controller's page does (MayUnassign, DevicesViewModel.cs
            // 1327-1334, and AskToUnassign, DevicesPage.xaml.cs 611-624).
            B.step("the filled chip, and Cancel");
            var question = async function (what) {
                await press(a.el, "the filled chip " + what);
                var d = await B.waitFor(function () { var n = document.querySelector(".cf-dialog"); return n && shown(n) && n; }, 3000, "the question " + what);
                var foot = d.querySelectorAll(".pr-dlg-foot > button"), sub = d.querySelector(".pr-dlg-subtitle").textContent;
                var names = picked().map(function (r) { return r.DeviceName; }).join(", ");
                if (d.querySelector(".pr-dlg-title").textContent !== "Unassign Device" || foot.length !== 2 || foot[1].textContent !== "Unassign"
                    || sub.indexOf(names + " will stop driving " + a.item.Label + ",") !== 0) throw new Error("the question " + what + " is not the X's: " + JSON.stringify(sub));
                return foot;
            };
            B.click((await question("the first time"))[0], "Cancel");
            await B.waitFor(function () { return !document.querySelector(".cf-dialog"); }, 3000, "the question to go");
            await B.sleep(300);
            a = await chipLooks(slot, true, false, "the chip after Cancel, filled");
            if (calls("BatchToggleSlotCommand").length !== 2 || !uses(slot, mouse) || !uses(slot, pad) || !uses(slot, stick)) throw new Error("Cancel took a device off");
            B.step("the filled chip, and Unassign");
            B.click((await question("the second time"))[1], "Unassign");
            await B.waitFor(function () { var x = chipOf(slot); return x && x.item.IsAssigned !== true && x.item.IsPartly !== true; }, 8000, "the chip to empty");
            await B.waitFor(function () { return !uses(slot, mouse) && !uses(slot, pad) && !uses(slot, stick); }, 8000, "no device on the controller");
            a = await chipLooks(slot, false, false, "the chip once all three are off, empty");
            if (calls("BatchToggleSlotCommand").length !== 3) throw new Error("the presses sent " + calls("BatchToggleSlotCommand").length + " BatchToggleSlotCommand");
            if (uses(other, mouse) || uses(other, pad) || uses(other, stick)) throw new Error("a press put a device on the other controller");
            out.records.push({ line: 3159, check: "a chip of the card for several devices ran BatchToggleSlotCommand with its controller's PadIndex: with two rows picked it put both devices on the controller and filled, with a third row picked it showed the ember edge and words of IsPartly, its fill lifting under the pointer, and a press put all three on and filled it, then a press asked before it took all three off: Cancel sent nothing and left the chip filled, Unassign took them off" });
            out.notes.push("the chips: two controllers made, a press with two rows picked put both on the first and filled the chip, a third row made it partly with ember edge and words, a press put all three on and a press took all three off, the other controller untouched");
        } else if (phase === "hide") {
            B.step("two rows");
            var listed = await pickRows([mouse, pad], "two rows");
            var ch = await cardFor(listed, "two rows");
            B.step("Hide from List");
            await press(ch.querySelector(".dv-batch-hide"), "Hide from List");
            await B.waitFor(function () { return mouse.IsHiddenFromList === true && pad.IsHiddenFromList === true; }, 8000, "both rows hidden");
            await B.waitFor(function () { return vm.PickedCount === 0 && !shown(card()); }, 8000, "the pick let go");
            if (calls("HideFromListCommand").length !== 1) throw new Error("Hide from List sent " + calls("HideFromListCommand").length + " HideFromListCommand");
            if (stick.IsHiddenFromList === true) throw new Error("Hide from List hid a row not picked");
            if (!shown(document.querySelector("#page-devices .dv-empty"))) throw new Error("the hint for no pick does not show after the pick was let go");
            B.step("the Hidden fold");
            hiddenFold = await B.waitFor(function () {
                var f = document.querySelector('#page-devices .dv-fold[data-state-key="Devices.Hidden"]');
                return f && shown(f) ? f : null;
            }, 8000, "the Hidden fold");
            if (!hiddenFold.classList.contains("expanded")) {
                await press(hiddenFold.querySelector(".fold-line > .fold-head"), "the Hidden fold's line");
                await B.waitFor(function () { return hiddenFold.classList.contains("expanded"); }, 3000, "the Hidden fold to open");
            }
            await B.waitFor(function () { var a1 = rowElOf(mouse), b1 = rowElOf(pad); return a1 && b1 && hiddenFold.contains(a1) && hiddenFold.contains(b1) && shown(a1) && shown(b1); }, 8000, "both rows in the Hidden fold");
            var folded = await pickRows([mouse, pad], "two hidden rows");
            ch = await cardFor(folded, "two hidden rows");
            B.step("Show in List");
            await press(ch.querySelector(".dv-batch-show"), "Show in List");
            await B.waitFor(function () { return mouse.IsHiddenFromList !== true && pad.IsHiddenFromList !== true; }, 8000, "both rows shown");
            await B.waitFor(function () { return vm.PickedCount === 0 && !shown(card()); }, 8000, "the pick let go");
            if (calls("ShowInListCommand").length !== 1) throw new Error("Show in List sent " + calls("ShowInListCommand").length + " ShowInListCommand");
            await B.waitFor(function () { var a2 = rowElOf(mouse), b2 = rowElOf(pad); return a2 && b2 && !hiddenFold.contains(a2) && !hiddenFold.contains(b2); }, 8000, "both rows out of the Hidden fold");
            out.records.push({ line: 3197, check: "Hide from List on the card for several devices ran HideFromListCommand once, both picked rows went to the Hidden fold and the pick was let go" });
            out.records.push({ line: 3208, check: "with two rows picked in the Hidden fold the card showed Show in List and no Hide from List, and Show in List ran ShowInListCommand once, both rows went back to the list and the pick was let go" });
            out.notes.push("Hide from List hid the two picked rows and let go of the pick, and Show in List with both picked in the Hidden fold put them back");
        } else if (phase === "remove") {
            B.step("two rows");
            var gone = await pickRows([mouse, stick], "two rows");
            var cr = await cardFor(gone, "two rows");
            var rmButton = cr.querySelectorAll(".dv-batch-line > button")[1];
            B.step("Remove Devices, then Cancel");
            await press(rmButton, "Remove Devices");
            var q1 = await confirmShown(2);
            B.click(q1.cancel, "Cancel");
            await B.waitFor(function () { return !document.querySelector(".cf-dialog"); }, 3000, "the confirm to go after Cancel");
            await B.sleep(400);
            if (calls("RemoveDevice").length || calls("RemoveDevices").length || list(vm.Devices).indexOf(mouse) < 0 || list(vm.Devices).indexOf(stick) < 0) throw new Error("Cancel removed a device");
            if (!samePick(gone)) throw new Error("Cancel changed the pick");
            B.step("Remove Devices, then Remove");
            await press(rmButton, "Remove Devices");
            var q2 = await confirmShown(2);
            B.click(q2.act, "Remove");
            await B.waitFor(function () { return list(vm.Devices).indexOf(mouse) < 0 && list(vm.Devices).indexOf(stick) < 0; }, 8000, "both rows to leave the list");
            var removes = calls("RemoveDevices");
            if (removes.length !== 1 || removes[0].id !== vm.$id || !Array.isArray(removes[0].arg) || removes[0].arg.length !== gone.length
                || gone.some(function (r, i) { return removes[0].arg[i] !== r; }))
                throw new Error("Remove sent " + removes.length + " RemoveDevices, or not with the picked rows in the pick's order");
            if (calls("RemoveDevice").length) throw new Error("Remove sent RemoveDevice besides RemoveDevices");
            await B.waitFor(function () { return vm.PickedCount === 0 && !shown(card()) && status() === "Device removed."; }, 8000, "the pick let go and the status line to read Status_DeviceRemoved");
            if (list(vm.Devices).indexOf(pad) < 0) throw new Error("Remove took a row not picked");
            var back = await B.waitFor(function () {
                var m1 = deviceRow("PadForge Test Mouse"), s1 = deviceRow("PadForge Test Joystick");
                return m1 && s1 && m1 !== mouse && s1 !== stick ? true : null;
            }, 15000, "the devices to come back").catch(function () { return false; });
            out.records.push({ line: 3226, check: "Remove Devices asked the shared confirm once with Devices_RemoveDevices and the count, Cancel removed nothing, and Remove sent RemoveDevices once with the picked rows in the pick's order, which runs RemoveRows once with both, both rows left the list, the pick was let go and the status line read Status_DeviceRemoved" });
            out.notes.push("Remove Devices asked once for 2, Cancel kept both, Remove sent one RemoveDevices with both rows in the pick's order and both left the list, the third device stayed, and the two, still plugged in, " + (back ? "came back as new rows" : "did not come back within 15 s"));
        } else {
            // A pick of the joystick first, so the click on the mouse adds a
            // row whatever the box held before.
            B.step("the joystick, wide");
            await press(nameCell(stick, "the joystick"), "the joystick's row", false);
            await B.waitFor(function () { return vm.SelectedDevice === stick && vm.PickedCount === 1; }, 8000, "the joystick's pick");
            var root = document.getElementById("page-devices");
            squeeze = document.createElement("style");
            squeeze.textContent = "#page-devices { width: 900px !important; max-width: 900px !important; }\n";
            document.head.appendChild(squeeze);
            await B.waitFor(function () { return root.classList.contains("dv-stacked"); }, 4000, "the stacked layout");
            var bodyEl = root.querySelector(".dv-body"), listEl = root.querySelector(".dv-listscroll"), panelEl = root.querySelector(".dv-panelscroll");
            var listH = listEl.getBoundingClientRect().height, room = root.getBoundingClientRect().bottom - bodyEl.getBoundingClientRect().top - 36;
            var H = Math.floor(Math.min(listH - 8, room));
            if (H < 120) throw new Error("the list is too short to stand the panel out of the body's view");
            squeeze.textContent += "#page-devices .dv-body { flex: none !important; height: " + H + "px !important; }\n";
            await settled(bodyEl, "the body");
            var inView = function (el) {
                var r = el.getBoundingClientRect(), b = bodyEl.getBoundingClientRect();
                return r.height > 0 && (r.top >= b.top - 1 && r.bottom <= b.bottom + 1 || r.top <= b.top + 1 && r.bottom >= b.bottom - 1);
            };
            // The body at its top, then the row brought in the least way:
            // the panel stays under the view, since the row ends at most
            // where the list ends and the panel stands 16 under it.
            var from = async function (row, what) {
                bodyEl.scrollTop = 0;
                rowElOf(row).scrollIntoView({ block: "nearest", inline: "nearest" });
                await B.sleep(100);
                if (panelEl.getBoundingClientRect().top < bodyEl.getBoundingClientRect().bottom - 1) throw new Error("the panel shows in the body's view before the click on " + what);
                return bodyEl.scrollTop;
            };
            B.step("one row");
            var s0 = await from(mouse, "the mouse's row");
            await press(nameCell(mouse, "the mouse"), "the mouse's row", false, { noScroll: true });
            await B.waitFor(function () { return vm.SelectedDevice === mouse && vm.PickedCount === 1; }, 8000, "the mouse's pick");
            var ident = root.querySelector(".dv-identity");
            await B.waitFor(function () { return bodyEl.scrollTop > s0 && inView(ident); }, 4000, "the device's own card in view");
            out.notes.push("stacked: a click that picked a row brought the device's own card into view, the body scrolled " + Math.round(bodyEl.scrollTop - s0) + " down");
            B.step("two rows");
            s0 = await from(pad, "the pad's row");
            await press(nameCell(pad, "the pad"), "the pad's row", true, { noScroll: true });
            await B.waitFor(function () { return sameSet(picked(), [mouse, pad]); }, 8000, "the pick of two rows");
            await cardFor(inListOrder([mouse, pad]), "two rows, stacked");
            await B.waitFor(function () { return bodyEl.scrollTop > s0 && inView(card()); }, 4000, "the batch card in view");
            out.notes.push("stacked: a Ctrl click that added a row brought the card for several devices into view, the body scrolled " + Math.round(bodyEl.scrollTop - s0) + " down");
            B.step("a click that takes a row out");
            s0 = await from(pad, "the pad's row");
            await press(nameCell(pad, "the pad"), "the pad's row again", true, { noScroll: true });
            await B.waitFor(function () { return samePick([mouse]); }, 8000, "the pick of one row");
            await B.sleep(600);
            if (bodyEl.scrollTop !== s0) throw new Error("a Ctrl click that took a row out of the pick scrolled the body");
            out.notes.push("stacked: a Ctrl click that took a row out of the pick left the body where it stood");
            B.step("an arrow onto a picked row");
            // The mouse's neighbor in its list, under it or above it.
            var els = rowEls(), at = els.indexOf(rowElOf(mouse));
            var under = els[at + 1], isUnder = !!under && under.closest(".dv-list") === els[at].closest(".dv-list");
            var next = els[isUnder ? at + 1 : at - 1].boxRowView.row;
            await pickRows([next, mouse], "two neighbors");
            s0 = await from(mouse, "the arrow");
            await B.press(rowElOf(mouse), isUnder ? "ArrowDown" : "ArrowUp", "the mouse's row");
            await B.waitFor(function () { return samePick([next]) && vm.SelectedDevice === next; }, 8000, "the pick of the row the arrow went to");
            if (document.activeElement !== rowElOf(next)) throw new Error("the row the arrow went to has no focus");
            await B.waitFor(function () { return bodyEl.scrollTop > s0 && inView(ident); }, 4000, "the card of the row the arrow went to in view");
            out.notes.push("stacked: with two rows picked, an arrow from one onto the other picked that one alone, and its own card came into view, the body scrolled " + Math.round(bodyEl.scrollTop - s0) + " down");
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (squeeze) squeeze.remove();
            if (asked) asked.stop();
            if (hiddenFold && hiddenFold.boxFold) hiddenFold.boxFold.expand(false);
            if (hiddenFold && window.BoxUI && window.BoxUI.CardFoldState) window.BoxUI.CardFoldState.set("Devices.Hidden", false);
            var left = S.navItems().map(function (nv) { return nv.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var k = 0; k < left.length; k++) {
                var pi = left[k];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: pi });
                await B.waitFor(function () { return !S.navItemOf(pi); }, 10000, "slot " + (pi + 1) + "'s delete");
            }
            if (made.length) out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
            if (focused) await B.focusPage(false);
            location.hash = startHash;
        } catch (e2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e2 && e2.message || e2);
        }
    }
    return out;
})()
