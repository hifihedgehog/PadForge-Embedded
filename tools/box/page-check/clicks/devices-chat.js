// Clicks the Devices page's Manage Chat Commands (pages/devices.js, the
// Settings card's device tools, DevicesPage.xaml 2754-2829 and 2784-2786)
// on a box whose Twitch Chat is off with no channel. The run turns Twitch
// Chat on with extras-twitchchat.js's made-up channel, which no one
// streams on, so the box opens the Twitch Chat row
// (InputManager.TwitchChat.cs 22-75) and reads no chat. It checks:
// - Picking the Twitch Chat row shows the Settings card with Manage Chat
//   Commands, which the row's ShowManageChatCommands and the view model's
//   ShowDeviceTools gate.
// - Its click sends ManageChatCommands_Click, the box holds the chat
//   commands dialog as the Dashboard's, and the page shows it, titled
//   Chat Commands. Its Close closes it.
// The run turns the chat off and clears the channel at the end. Copy the
// box's settings first and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var CHANNEL = "qv93tzx81bx"; // extras-twitchchat.js's
    var TOOL = "Manage Chat Commands", TITLE = "Chat Commands", CLOSE = "Close"; // Strings.resx 6332, 6333 and 4737
    var turnedOn = false, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function engine() { var r = M.root(); return r && r.Live ? r.Live.Engine : null; }
    function devices() { return M.root().Devices; }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    async function press(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    function tool() {
        return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-settings .dv-tools .dv-device-button"),
            function (b) { return shown(b) && b.textContent === TOOL; })[0] || null;
    }

    async function test() {
        var e = engine();
        if (!e) throw new Error("the box sends no Dashboard");
        if (e.EnableTwitchChat !== false || String(e.TwitchChatChannel || "") !== "") throw new Error("the run starts with the chat off and no channel");
        M.set(e, "EnableTwitchChat", true);
        turnedOn = true;
        M.set(e, "TwitchChatChannel", CHANNEL);
        await B.waitFor(function () { return e.IsTwitchChatOpen === true; }, 20000, "the Twitch Chat row to open");

        location.hash = "#/devices";
        var vm = devices();
        var row = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) { return r && r.DeviceTypeKey === "TwitchChat" && r.IsOnline === true && rowElOf(r); })[0];
        }, 20000, "the Twitch Chat row drawn");
        if (row.ShowManageChatCommands !== true) throw new Error("the row offers no chat commands");
        // Another row first, whose card shows no chat tool.
        var other = list(vm.Devices).filter(function (r) { return r && r !== row && r.IsOnline === true && rowElOf(r); })[0];
        if (!other) throw new Error("no other row drawn");
        await press(rowElOf(other).querySelector(".dv-namecell") || rowElOf(other), "another row");
        await B.waitFor(function () { return vm.SelectedDevice === other && vm.PickedCount === 1; }, 8000, "the other row's pick");
        await B.sleep(500);
        if (tool()) throw new Error("the tool shows for a row that is not Twitch Chat");
        await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the Twitch Chat row");
        await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, "the row's pick");
        await B.waitFor(function () { return vm.ShowDeviceTools === true && tool(); }, 8000, "Manage Chat Commands");
        // The card is made again as the pick's members arrive, so the
        // button is read again once it has settled.
        await B.sleep(600);
        var b = await B.waitFor(tool, 4000, "Manage Chat Commands after the card settled");
        var bb = b.getBoundingClientRect();
        out.notes.push("the tool is " + Math.round(bb.height) + " tall; card shown " + shown(document.querySelector("#page-devices .dv-settings")));

        var heard = B.asks(["ManageChatCommands_Click"]);
        await press(b, TOOL);
        await B.sleep(3000);
        out.notes.push("after the press: calls " + heard.got.length + ", captured engine's dialog " + typeof e.ChatCommandsDialog
            + ", current engine's " + typeof (engine() || {}).ChatCommandsDialog + ", same engine " + (engine() === e)
            + ", dialogs drawn " + Array.prototype.map.call(document.querySelectorAll(".pr-dialog"), function (d) { return d.className + (shown(d) ? " shown" : " hidden"); }).join("; "));
        var dlg = await B.waitFor(function () {
            var d = document.querySelector(".pr-dialog.cc-dialog");
            return e.ChatCommandsDialog && typeof e.ChatCommandsDialog === "object" && shown(d) && d;
        }, 8000, "the chat commands dialog");
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].id !== vm.$id) throw new Error("the tool sent " + heard.got.length + " calls");
        var title = document.getElementById("cc-dlg-title");
        if (!title || title.textContent !== TITLE || !dlg.contains(title)) throw new Error("the dialog is not titled " + TITLE);
        var close = Array.prototype.filter.call(dlg.querySelectorAll("button"), function (x) { return shown(x) && x.textContent === CLOSE; })[0];
        if (!close) throw new Error("the dialog has no Close");
        await press(close, "the dialog's Close");
        await B.waitFor(function () { return !e.ChatCommandsDialog && !shown(document.querySelector(".pr-dialog.cc-dialog")); }, 8000, "the dialog to close");
        out.records.push({ line: 2781, check: "picking the Twitch Chat row shows the Settings card with Manage Chat Commands, a DeviceButton, while "
            + "the row's ShowManageChatCommands and the view model's ShowDeviceTools hold. Its click sends ManageChatCommands_Click, the box "
            + "holds the chat commands dialog as the Dashboard's and the page shows it, titled Chat Commands, and its Close closes it" });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) && engine(); }, 20000, "the graph");
        await test();
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            var e = engine();
            if (turnedOn && e) {
                M.set(e, "TwitchChatChannel", "");
                M.set(e, "EnableTwitchChat", false);
                await B.waitFor(function () { return e.EnableTwitchChat === false && String(e.TwitchChatChannel || "") === ""; }, 8000, "the chat off");
            }
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
