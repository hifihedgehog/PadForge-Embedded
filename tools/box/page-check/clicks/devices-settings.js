// Drives the Devices page's Settings card (DevicesPage.xaml 2508-2828 at b09a9a31c)
// for a mouse, through the parts of the card the page draws: its title,
// Reset All (2515) and the Mouse DPI row (2635), with the row's box and
// reset. Run it on a board with tools/linux-probe/uinput-mouse.c's mouse
// and a second device plugged in, the settings copied first and put back
// after. Its two parts run one at a time, named by --set's phase, with the
// page acting as the focused window (cdp.py's cdpFocus), so the browser
// raises blur as a person's browser does.
//
// Both phases pick the mouse's row with the real mouse and check that the
// card shows while ShowSettingsCard holds: its title Settings, Reset All
// shown while HasResettableSettings holds with the tooltip Reset
// Settings, and the Mouse DPI row with its label and tooltip, the box
// showing the row's MouseDpi and named Mouse DPI, the row's reset, and the
// note. Then each checks these.
// - Text that is not a whole number, 1.5, rings the box red and writes
//   nothing, and leaving the box still runs MouseDpi_LostFocus, which
//   saves the row whatever the box held (xaml.cs 783-791).
// - A number typed and then left by a press on another row with the real
//   mouse goes to the mouse's row, and MouseDpi_LostFocus runs, both
//   before the pick moves: the row takes the focus before the press picks
//   it (wpf ListBoxItem.cs 267-274). The other row's MouseDpi stays, and
//   the other row, a device with no Mouse DPI, hides the card. The mouse's
//   row picked again shows the number.
// Phase "write", the default, types 1,600 and leaves the mouse's MouseDpi
// at 1600, for the saved file to be read. Phase "reset" first runs the
// row's reset, ResetSelectedDeviceSettingCommand with MouseDpi, after
// which the box shows 0, then types 800 as above, and then runs Reset
// All, ResetSettingsCardCommand, after which the box shows 0.
// The notes name no device: they give kinds and numbers only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var phase = args.phase || "write";
    var out = B.result("Views/DevicesPage.xaml");
    var startHash = location.hash, focused = false, asked = null, wrote = null;
    var TIP = "The counts this mouse reports for each inch it moves, as its maker" + String.fromCharCode(0x2019) + "s software sets it.";
    var NOTE = "With the DPI set, Mouse Travel also shows its travel in centimeters. 0 means not set.";
    var vm = null, mouseRow = null, other = null, otherDpi = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    function card() { return document.querySelector("#page-devices .dv-settings"); }
    function dpiBox() { var c = card(); return c ? c.querySelector(".dv-settings-dpi input.dv-number") : null; }
    function calls(command) { return asked.got.filter(function (g) { return g.command === command; }); }
    // The page's writes of some members, heard as the kit's asks hears its
    // calls: each set that goes through padforge.model.set, which the page's
    // Source looks up on each write (pad-kit.js, Source's set).
    function sets(props) {
        var own = M.set, got = [];
        M.set = function (obj, prop, value) {
            if (props.indexOf(prop) >= 0) got.push({ t: performance.now(), id: obj && obj.$id, prop: prop, value: value });
            return own.apply(this, arguments);
        };
        return { got: got, stop: function () { M.set = own; return got; } };
    }
    // A press and release with the real mouse at the middle of a row's name.
    async function pressRow(row, what) {
        var el = rowElOf(row);
        if (!el) throw new Error("no row for " + what);
        var cell = B.reachable(el.querySelector(".dv-namecell") || el, what);
        var r = cell.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function pick(row, what) {
        await pressRow(row, what);
        await B.waitFor(function () { return vm.SelectedDevice === row; }, 8000, what + "'s pick");
    }
    // Types a text into the box with the focus kept there.
    function typeIn(box, text) {
        B.reachable(box, "the Mouse DPI box");
        box.focus();
        if (document.activeElement !== box) throw new Error("the Mouse DPI box did not take the focus");
        box.value = text;
        box.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }

    // The mouse's row picked with the real mouse, and its card as drawn.
    async function mouseCard() {
        await pick(mouseRow, "the mouse's row");
        var c = await B.waitFor(function () { var e = card(); return e && shown(e) && shown(dpiBox()) ? e : null; }, 8000, "the Settings card for the mouse");
        if (vm.ShowSettingsCard !== true) throw new Error("the card shows while ShowSettingsCard is " + vm.ShowSettingsCard);
        var title = c.querySelector(".dv-settings-head > .dv-test-title");
        if (!title || title.textContent !== "Settings") throw new Error("the card's title reads " + (title && title.textContent));
        var all = c.querySelector(".dv-settings-head > .reset-all");
        if (!all) throw new Error("the card has no Reset All");
        // HasResettableSettings can come a message after the card's facts,
        // and the page draws it in the frame after.
        try {
            await B.waitFor(function () { return shown(all) === (vm.HasResettableSettings === true); }, 3000, "Reset All");
        } catch (e) {
            throw new Error("Reset All is " + (shown(all) ? "shown" : "hidden") + " while HasResettableSettings is " + vm.HasResettableSettings);
        }
        if (vm.HasResettableSettings !== true) throw new Error("HasResettableSettings is " + vm.HasResettableSettings + " for a mouse");
        if (all.textContent.trim() !== "Reset All" || all.title !== "Reset Settings") throw new Error("Reset All reads " + all.textContent.trim() + " with the tooltip " + all.title);
        if (all.disabled) throw new Error("Reset All is disabled");
        var row = c.querySelector(".dv-settings-dpi > .setting-row");
        if (!row || row.title !== TIP) throw new Error("the Mouse DPI row's tooltip is not Devices_MouseDpi_Tooltip");
        var label = row.querySelector(".dv-settings-label");
        if (!label || label.textContent !== "Mouse DPI") throw new Error("the row's label reads " + (label && label.textContent));
        var box = dpiBox();
        await B.waitFor(function () { return box.value === String(mouseRow.MouseDpi); }, 4000, "the box to show the row's MouseDpi");
        if (box.getAttribute("aria-label") !== "Mouse DPI") throw new Error("the box is named " + box.getAttribute("aria-label"));
        if (box.classList.contains("invalid")) throw new Error("a new box is ringed red");
        var reset = row.querySelector('.quiet-reset[data-ui="SettingResetButton"]');
        if (!reset || reset.getAttribute("data-setting-label") !== "Mouse DPI" || reset.disabled) throw new Error("the row's reset is missing, unnamed or disabled");
        var note = c.querySelector(".dv-settings-note");
        if (!shown(note) || note.textContent !== NOTE) throw new Error("the note is missing or reads otherwise");
        return { el: c, all: all, box: box, reset: reset };
    }

    // 1.5, which no int reads, left by the box's own blur.
    async function notWhole(c) {
        var lostBefore = calls("MouseDpi_LostFocus").length, wroteBefore = wrote.got.length, had = mouseRow.MouseDpi;
        await B.typeThenLeave(c.box, "1.5", "the Mouse DPI box");
        await B.sleep(600);
        if (!c.box.classList.contains("invalid") || c.box.getAttribute("aria-invalid") !== "true") throw new Error("1.5 left the box without the red ring");
        if (wrote.got.length !== wroteBefore) throw new Error("1.5 sent " + (wrote.got.length - wroteBefore) + " writes");
        if (c.box.value !== "1.5") throw new Error("the box's text became " + c.box.value);
        if (mouseRow.MouseDpi !== had) throw new Error("the mouse's MouseDpi became " + mouseRow.MouseDpi);
        var lost = calls("MouseDpi_LostFocus").slice(lostBefore);
        if (lost.length !== 1 || lost[0].id !== vm.$id) throw new Error("leaving the box with 1.5 sent " + lost.length + " MouseDpi_LostFocus");
    }

    // A number typed and left by a press on the other row, then the
    // mouse's row picked again.
    async function leftByRow(c, text, value) {
        var lostBefore = calls("MouseDpi_LostFocus").length, wroteBefore = wrote.got.length, picksBefore = calls("SetPicked").length;
        typeIn(c.box, text);
        await pick(other, "the other row");
        await B.waitFor(function () { return mouseRow.MouseDpi === value; }, 8000, "the mouse's MouseDpi to be " + value);
        var w = wrote.got.slice(wroteBefore);
        if (w.length !== 1 || w[0].id !== mouseRow.$id || w[0].value !== value)
            throw new Error("the press sent " + w.length + " writes" + (w[0] ? ", the first of " + w[0].value + (w[0].id === mouseRow.$id ? " to the mouse" : " elsewhere") : ""));
        var lost = calls("MouseDpi_LostFocus").slice(lostBefore);
        // The pick's rows are the page's own objects (devices.js, askPick).
        var moved = calls("SetPicked").slice(picksBefore).filter(function (g) { return list(g.arg).length === 1 && list(g.arg)[0] === other; })[0];
        if (lost.length !== 1) throw new Error("the press sent " + lost.length + " MouseDpi_LostFocus");
        if (!moved) throw new Error("the press sent no SetPicked for the other row");
        if (!(w[0].t <= lost[0].t && lost[0].t <= moved.t)) throw new Error("the write, MouseDpi_LostFocus and the pick went in another order");
        if (other.MouseDpi !== otherDpi) throw new Error("the other row's MouseDpi became " + other.MouseDpi);
        await B.waitFor(function () { var e = card(); return e && !shown(e); }, 8000, "the card to hide for the other row");
        var again = await mouseCard();
        if (again.box.value !== String(value)) throw new Error("the mouse's row picked again shows " + again.box.value);
        return again;
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        if (phase !== "write" && phase !== "reset") throw new Error("no phase " + phase);
        B.deadline(args.limitMs || 150000);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/devices";
        vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) ? r.Devices : null; }, 20000, "Root.Devices");
        mouseRow = list(vm.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && r.ProductName === "PadForge Test Mouse";
        })[0];
        if (!mouseRow) throw new Error("no connected PadForge Test Mouse in the list");
        if (mouseRow.ShowMouseDpi !== true) throw new Error("the mouse's row has ShowMouseDpi " + mouseRow.ShowMouseDpi);
        var others = list(vm.Devices).filter(function (r) {
            return r && r !== mouseRow && r.IsOnline === true && r.IsHiddenFromList !== true && r.ShowMouseDpi !== true && rowElOf(r);
        });
        others.sort(function (a, b) { return (b.IsGamepad === true) - (a.IsGamepad === true); });
        other = others[0];
        if (!other) throw new Error("no second connected device without Mouse DPI in the list");
        otherDpi = other.MouseDpi;
        var kind = other.IsGamepad === true ? "gamepad" : "device";
        asked = B.asks(["MouseDpi_LostFocus", "SetPicked", "ResetSelectedDeviceSettingCommand", "ResetSettingsCardCommand"]);
        wrote = sets(["MouseDpi"]);

        if (phase === "write") {
            if (mouseRow.MouseDpi !== 0) throw new Error("the mouse's MouseDpi is " + mouseRow.MouseDpi + " at the start: run phase write where it is 0");
            B.step("the mouse's card");
            var c = await mouseCard();
            out.notes.push("the card shows its title, Reset All, the Mouse DPI row with its tooltip, the box at " + c.box.value + ", the row's reset and the note");
            B.step("text that is not a whole number");
            await notWhole(c);
            out.notes.push("1.5 rang the box red, wrote nothing, and leaving it ran MouseDpi_LostFocus");
            B.step("1,600 left by a press on another row");
            await leftByRow(c, "1,600", 1600);
            out.records.push({ line: 2635, check: "1,600 typed in the Mouse DPI box and left by a press on another row went to the mouse's row as 1600, and MouseDpi_LostFocus ran, before the pick moved. 1.5 rang the box red and wrote nothing" });
            out.notes.push("1,600 left by a press on the " + kind + "'s row reached the mouse's row as 1600 before the pick moved, the card hid for the " + kind
                + ", whose MouseDpi stayed " + otherDpi + ", and the mouse's row picked again showed 1600, left there for the saved file");
        } else {
            if (mouseRow.MouseDpi === 0) throw new Error("the mouse's MouseDpi is 0 at the start: run phase reset after phase write");
            var start = mouseRow.MouseDpi;
            B.step("the mouse's card");
            var c2 = await mouseCard();
            B.step("the row's reset");
            B.click(c2.reset, "the row's reset");
            await B.waitFor(function () { return mouseRow.MouseDpi === 0 && c2.box.value === "0"; }, 8000, "the row's reset to show 0");
            var resets = calls("ResetSelectedDeviceSettingCommand");
            if (resets.length !== 1 || resets[0].id !== vm.$id || resets[0].arg !== "MouseDpi") throw new Error("the row's reset sent " + resets.length + " ResetSelectedDeviceSettingCommand");
            if (wrote.got.length) throw new Error("the row's reset wrote MouseDpi from the page");
            out.notes.push("the row's reset took the mouse's MouseDpi from " + start + " to 0");
            B.step("text that is not a whole number");
            await notWhole(c2);
            B.step("800 left by a press on another row");
            var c3 = await leftByRow(c2, "800", 800);
            out.records.push({ line: 2635, check: "the Mouse DPI row's reset ran ResetSelectedDeviceSettingCommand with MouseDpi and the box showed 0. 800 typed in the box and left by a press on another row went to the mouse's row, and MouseDpi_LostFocus ran, before the pick moved. 1.5 rang the box red and wrote nothing" });
            out.notes.push("1.5 rang the box red and wrote nothing, and 800 left by a press on the " + kind + "'s row reached the mouse's row before the pick moved");
            B.step("Reset All");
            B.click(c3.all, "Reset All");
            await B.waitFor(function () { return mouseRow.MouseDpi === 0 && c3.box.value === "0"; }, 8000, "Reset All to show 0");
            var alls = calls("ResetSettingsCardCommand");
            if (alls.length !== 1 || alls[0].id !== vm.$id) throw new Error("Reset All sent " + alls.length + " ResetSettingsCardCommand");
            out.records.push({ line: 2515, check: "Reset All ran ResetSettingsCardCommand, and the Mouse DPI box went from 800 to 0" });
            out.notes.push("Reset All put the mouse's MouseDpi back to 0");
        }
        if (other.MouseDpi !== otherDpi) throw new Error("the other row's MouseDpi became " + other.MouseDpi);
        var shot = card();
        if (shot) shot.scrollIntoView({ block: "start" });
        await B.sleep(300);
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (wrote) wrote.stop();
            if (asked) asked.stop();
            if (focused) await B.focusPage(false);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
