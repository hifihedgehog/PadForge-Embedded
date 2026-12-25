// Clicks the Mappings list's fold of the devices that are not connected
// (pages/pad-mappings.js, layoutList and headCell, PadPage.xaml 2222-2234)
// on a box. The run takes two test joysticks, tools/linux-probe/
// uinput-joystick.c with the IDs 1209:0001 and 1209:0002, and
// runs in two phases around a step of its operator's.
// --set {"phase":"setup"} makes an Xbox controller holding the second
// joystick, drops the first on its card (OnSidebarCardDrop) and leaves the
// controller. The operator then stops the first joystick, so its column is
// a device that is not connected.
// --set {"phase":"test"} opens the controller's Buttons list and narrows
// the window until its two columns no longer fit at 180 each, and checks:
// - The page sends the head cells' width, the box folds the away device's
//   column (ApplyListFold, PadViewModel.List.cs 323-357), and the page draws
//   the fold's head with the box's words, "1 not connected", and no column
//   for the away device.
// - The fold's head sends OpenAwayColumnsCommand, after which the box shows
//   the away device's column and hides the fold, and the page draws it.
// Each read on a fresh connection as well. The test phase deletes the
// controller at the end, whatever happened before, and gives the window its
// size back. Run it on a board with the settings copied first and put back
// after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, keep = false, sized = false;
    var LIST = "List", FOLD = "1 not connected"; // Pad_View_List and Pad_List_NotConnected_Format, Strings.resx 396 and 2463

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function stick(product) {
        return list(M.root().Devices.Devices).filter(function (r) {
            return r && r.VendorId === 0x1209 && r.ProductId === product;
        })[0] || null;
    }
    function holdsDevice(pi, row) {
        var p = S.padOf(pi);
        return !!p && list(p.MappedDevices).some(function (d) { return d && d.InstanceGuid === row.InstanceGuid; });
    }
    function columns(pad) { return list(pad.ListColumns).filter(Boolean); }

    async function setup() {
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var rows = await B.waitFor(function () {
            var a = stick(0x0001), b = stick(0x0002);
            return a && b && a.IsOnline === true && b.IsOnline === true && { a: a, b: b };
        }, 20000, "the two connected test joysticks");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows.b.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        await B.waitFor(function () { return holdsDevice(pi, rows.b); }, 10000, "the controller to hold the second joystick");
        M.invoke(M.root(), "OnSidebarCardDrop", { PadIndex: pi, Devices: [{ $ref: rows.a.$id }] });
        await B.waitFor(function () { return holdsDevice(pi, rows.a) && holdsDevice(pi, rows.b); }, 10000, "the controller to hold both joysticks");
        keep = true;
        out.notes.push("made slot " + pi + " holding both joysticks, and left it");
    }

    async function test() {
        var navs = S.navItems();
        if (navs.length !== 1) throw new Error("the box lists " + navs.length + " controllers, not the setup's one");
        made = [navs[0].PadIndex];
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            var cols = p ? columns(p) : [];
            var devs = cols.filter(function (c) { return c.IsFold !== true && c.Device; });
            return devs.length === 2 && devs.filter(function (c) { return c.IsAway === true; }).length === 1 && p;
        }, 15000, "two device columns, one of a device that is not connected");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var first = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[0];
            return shown(b) && b;
        }, 15000, "the section strip");
        B.click(first, "the first section");
        var listView = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll(".pm-headrow .segment"), function (b) { return b.textContent === LIST && shown(b); })[0];
        }, 10000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");
        await B.waitFor(function () { return shown(document.querySelector(".pm-listhead")); }, 10000, "the list's head");

        B.step("narrowing the window");
        var room = 0, width = 0;
        for (var w = 1300; w >= 600; w -= 50) {
            await B.viewSize(w, 900);
            sized = true;
            await B.sleep(300);
            var cells = document.querySelector(".pm-listhead .pm-cells");
            room = cells ? cells.clientWidth : 0;
            if (room > 0 && room < 2 * 180 - 1) { width = w; break; }
        }
        if (!width) throw new Error("no window width left the list's cells between 0 and 360 wide (last " + room + ")");
        out.notes.push("the window " + width + " wide left the cells " + room + " wide");

        B.step("the fold");
        function fold() { return columns(S.padOf(pi)).filter(function (c) { return c.IsFold === true; })[0]; }
        function awayCol() { return columns(S.padOf(pi)).filter(function (c) { return c.IsFold !== true && c.IsAway === true; })[0]; }
        await B.waitFor(function () { var f = fold(); return f && f.IsShown === true && awayCol().IsShown === false; }, 8000, "the box to fold the away column");
        var fresh = await B.fresh();
        if (fresh.get(fold().$id, "IsShown") !== true || fresh.get(awayCol().$id, "IsShown") !== false || fresh.get(fold().$id, "Name") !== FOLD)
            throw new Error("a fresh connection reads the fold otherwise");
        var head = await B.waitFor(function () {
            var b = document.querySelector(".pm-listhead .pm-foldhead");
            return b && shown(b) && b;
        }, 4000, "the fold's head");
        if (head.textContent !== FOLD || head.getAttribute("aria-label") !== FOLD) throw new Error("the fold's head reads " + head.textContent);
        var awayHead = document.querySelector('.pm-listhead .pm-hcell.away:not([hidden])');
        if (awayHead) throw new Error("the away device's column is drawn while folded");

        var heard = B.asks(["OpenAwayColumnsCommand"]);
        B.click(head, "the fold's head");
        await B.waitFor(function () { var f = fold(); return f && f.IsShown === false && awayCol().IsShown === true; }, 8000, "the box to open the away column");
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].id !== S.padOf(pi).$id) throw new Error("the head sent " + heard.got.length + " commands");
        fresh = await B.fresh();
        if (fresh.get(fold().$id, "IsShown") !== false || fresh.get(awayCol().$id, "IsShown") !== true)
            throw new Error("a fresh connection reads the opened columns otherwise");
        await B.waitFor(function () {
            var h2 = document.querySelector('.pm-listhead .pm-hcell.away');
            var fh = document.querySelector(".pm-listhead .pm-foldhead");
            return h2 && !h2.hidden && (!fh || !shown(fh));
        }, 4000, "the away column drawn and the fold gone");
        out.records.push({ line: 2222, check: "with two device columns that do not fit, the page sends the head cells' width and the "
            + "box folds the away device's column, which the page draws as the fold's head with the box's words, 1 not connected. "
            + "The head sends OpenAwayColumnsCommand and the box shows the away column and hides the fold. Read on a fresh connection" });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 240000);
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
    } finally {
        try {
            if (sized) await B.viewSize();
            if (focused) await B.focusPage(false);
            if (!keep || !out.ok) {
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
