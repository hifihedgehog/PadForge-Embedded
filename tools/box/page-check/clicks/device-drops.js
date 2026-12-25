// Puts a device on a controller by the two drags between the Devices page
// and the sidebar (MainWindow.xaml.cs 5444-5525 at bb59658c8), with the real mouse and
// the browser's own drag and drop (cdp.py's cdpMouse and cdpDrag), on a
// box that lists no controller at the start and has a connected device.
// The run makes two Xbox controllers, as Add a Controller's tiles make
// them (6264-6281), and checks these.
// - The Devices page shows the drag hint and its rows can be dragged, as
//   the box offers OnSidebarCardDrop.
// - A row dragged with the real mouse starts a drag with its card, and
//   over the first pill the drag links and the pill wears the accent edge
//   (5509-5520), which goes when the drag leaves the pill (5522-5525).
// - The drop on the pill sends OnSidebarCardDrop with the pill's slot and
//   the row (5481-5507), the box puts the device on that controller (its
//   MappedDevices), and no pill keeps the edge.
// - The second pill dragged out of the sidebar and let go over the row
//   sends TryAssignDeviceFromSidebarDrop with its slot and the row
//   (5362-5364 and 5444-5474), the box puts the device on that controller
//   too, and the release opens no page.
// - A pill let go over the page's title sends nothing.
// - With a second row in the list, a click on the device's row and a Ctrl
//   click on the other pick both, and a drag of the first shows the
//   count 2 (DevicesPage.xaml.cs 1212-1219) and its drop on the second
//   pill sends both, the dragged one first, and the box puts the other
//   device on that controller.
// The controllers it made are deleted at the end, whatever happened before.
// Run it with the settings copied first and put back after, and
// a virtual controller plugged in (tools/linux-probe/uinput-series.c on
// the board). The notes name no device: they give slots and counts only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("MainWindow.xaml.cs");
    var startHash = location.hash, made = [], asked = null, holding = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    // A call's arg names a row as {"$ref": id}, as the box reads it
    // (PageRoot.cs, Rows and Row).
    function refersTo(v, row) { return !!v && typeof v === "object" && v.$ref === row.$id; }
    function box(el) { return el.getBoundingClientRect(); }
    function middle(el) { var r = box(el); return [r.left + r.width / 2, r.top + r.height / 2]; }
    function pillOf(pad) {
        var e = document.querySelector('#slot-list > .slot-entry[data-pad="' + pad + '"]');
        if (!e) throw new Error("no pill for slot " + pad);
        return e.firstElementChild;
    }
    // A point on a pill clear of its buttons: the preset's name, at the
    // given share of the pill's height (slot-drag.js).
    function on(el, share) {
        var r = box(el), name = el.querySelector(".slot-name"), n = name ? box(name) : null;
        var x = n && n.width > 8 ? n.left + Math.min(n.width / 2, 20) : r.left + r.width / 2;
        return [x, r.top + r.height * share];
    }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    // A board whose USB port is wired to its own USB host gets the pad it
    // presents back as one more device, a second or more after a controller
    // here has taken one. The rows below it then move, also between the look
    // at a row's place and the press there. So the rows stand still for three
    // seconds before a row's place is taken.
    async function rowsAtRest() {
        var seen = null, since = 0;
        await B.waitFor(function () {
            var now = Array.prototype.map.call(document.querySelectorAll("#page-devices .dv-row"),
                function (e) { return e.boxRowView ? e.boxRowView.row.$id : ""; }).join(" ");
            if (now !== seen) { seen = now; since = Date.now(); }
            return Date.now() - since >= 3000;
        }, 20000, "the list's rows to stand still");
    }
    // Whether the controller's MappedDevices holds the device.
    function uses(pad, row) {
        var p = S.padOf(pad);
        return !!p && list(p.MappedDevices).some(function (d) { return d && String(d.InstanceGuid) === String(row.InstanceGuid); });
    }
    function sent(command) { return asked.got.filter(function (g) { return g.command === command; }); }
    function lit() { return document.querySelectorAll("#slot-list .slot-pill.swap-target"); }
    // The mouse's release after a drop. The drag took the pointer, so the
    // page hears no pointerup to wait for.
    async function release(x, y) {
        window.cdpMouse(JSON.stringify({ type: "mouseReleased", x: x, y: y, button: "left", buttons: 0, clickCount: 1 }));
        await B.sleep(150);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        if (S.takesDeviceDrops !== true) throw new Error("the shell takes no device drop: the box offers no OnSidebarCardDrop");
        var vm = M.root().Devices;
        var device = list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.IsHiddenFromList !== true; })[0];
        if (!device) throw new Error("no connected device to drag");
        for (var t = 0; t < 2; t++) {
            B.step("making controller " + (t + 1));
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            await B.waitFor(function () { return S.navItems().length === t + 1; }, 10000, "controller " + (t + 1) + " in the sidebar");
        }
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var first = made[0], second = made[1];
        await B.sleep(800);
        if (uses(first, device) || uses(second, device)) throw new Error("a new controller holds the device before any drag");
        out.notes.push("made slots " + made.join(",") + ", neither holding the connected device");

        location.hash = "#/devices";
        var rowEl = await B.waitFor(function () { return rowElOf(device); }, 10000, "the device's row");
        var hint = document.querySelector("#page-devices .dv-draghint");
        if (!hint || hint.hidden) throw new Error("the drag hint is hidden while the box takes drops");
        if (!rowEl.draggable) throw new Error("the row cannot be dragged while the box takes drops");
        asked = B.asks(["OnSidebarCardDrop", "TryAssignDeviceFromSidebarDrop"]);

        // A row onto the first pill, the real mouse starting the drag.
        B.step("the row onto the first pill");
        await B.dragHold(true);
        holding = true;
        var start = middle(rowEl.querySelector(".dv-namecell") || rowEl);
        await B.mouse("mouseMoved", start[0], start[1], 0);
        await B.mouse("mousePressed", start[0], start[1], 1);
        window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: start[0] + 8, y: start[1], button: "left", buttons: 1, clickCount: 0 }));
        await B.sleep(60);
        window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: start[0] + 16, y: start[1] + 4, button: "left", buttons: 1, clickCount: 0 }));
        var card = await B.waitFor(function () { return document.querySelector(".dv-dragcard"); }, 3000, "the drag's card");
        if (card.querySelector(".dv-dragcount")) throw new Error("a drag of one device shows a count");
        var p = on(pillOf(first), 0.5);
        await B.dragEvent("dragEnter", p[0], p[1]);
        await B.dragEvent("dragOver", p[0], p[1]);
        if (lit().length !== 1 || lit()[0] !== pillOf(first)) throw new Error("the pill under the drag does not wear the edge alone");
        var edge = getComputedStyle(pillOf(first)).borderTopColor;
        var title = document.querySelector("#page-devices .page-title");
        var away = middle(title);
        await B.dragEvent("dragOver", away[0], away[1]);
        if (lit().length) throw new Error("a pill kept the edge after the drag left it");
        await B.dragEvent("dragOver", p[0], p[1]);
        if (!pillOf(first).classList.contains("swap-target")) throw new Error("the pill lost the edge the drag came back to");
        await B.dragEvent("drop", p[0], p[1]);
        await release(p[0], p[1]);
        await B.dragHold(false);
        holding = false;
        if (document.querySelector(".dv-dragcard")) throw new Error("the drag's card stayed after the drop");
        if (lit().length) throw new Error("a pill kept the edge after the drop");
        var drops = sent("OnSidebarCardDrop");
        if (drops.length !== 1 || drops[0].arg.PadIndex !== first || list(drops[0].arg.Devices).length !== 1 || !refersTo(drops[0].arg.Devices[0], device))
            throw new Error("the drop sent " + drops.length + " OnSidebarCardDrop, to slot " + (drops[0] && drops[0].arg.PadIndex)
                + " with " + (drops[0] ? list(drops[0].arg.Devices).length : 0) + " devices");
        await B.waitFor(function () { return uses(first, device); }, 8000, "slot " + first + "'s MappedDevices to hold the device");
        if (uses(second, device)) throw new Error("the drop put the device on slot " + second + " too");
        if (location.hash !== "#/devices") throw new Error("the drop opened " + location.hash);
        out.notes.push("a row dropped on the pill of slot " + first + " sent OnSidebarCardDrop with one device, the pill wore the edge "
            + edge + " while the drag stood over it, and the box put the device on that controller");

        // The second pill out of the sidebar, let go over the row.
        B.step("the second pill onto the row");
        await rowsAtRest();
        rowEl = rowElOf(device);
        if (!rowEl) throw new Error("the row is gone after the drop");
        var target = middle(rowEl.querySelector(".dv-namecell") || rowEl);
        var from = on(pillOf(second), 0.5);
        await B.mouse("mouseMoved", from[0], from[1], 0);
        await B.mouse("mousePressed", from[0], from[1], 1);
        await B.mouse("mouseMoved", from[0], from[1] + 6, 1);
        await B.mouse("mouseMoved", (from[0] + target[0]) / 2, target[1], 1);
        await B.mouse("mouseMoved", target[0], target[1], 1);
        if (!document.querySelector(".slot-ghost")) throw new Error("no copy follows the pill");
        await B.mouse("mouseReleased", target[0], target[1], 0);
        await B.sleep(200);
        var tries = sent("TryAssignDeviceFromSidebarDrop");
        if (tries.length !== 1 || tries[0].arg.PadIndex !== second || !refersTo(tries[0].arg.Device, device))
            throw new Error("the pill's release over the row sent " + tries.length + " TryAssignDeviceFromSidebarDrop, to slot "
                + (tries[0] && tries[0].arg.PadIndex));
        await B.waitFor(function () { return uses(second, device); }, 8000, "slot " + second + "'s MappedDevices to hold the device");
        if (!uses(first, device)) throw new Error("the second assignment took the device off slot " + first);
        if (location.hash !== "#/devices") throw new Error("the pill's release opened " + location.hash);
        if (document.querySelector(".slot-ghost")) throw new Error("the pill's copy stayed after the release");
        out.notes.push("the pill of slot " + second + " let go over the row sent TryAssignDeviceFromSidebarDrop, and the box put the device on that controller too");

        // A pill let go over the page's title: no device there.
        B.step("a pill let go off any row");
        var before = tries.length + drops.length;
        var at = middle(document.querySelector("#page-devices .page-title"));
        from = on(pillOf(first), 0.5);
        await B.mouse("mouseMoved", from[0], from[1], 0);
        await B.mouse("mousePressed", from[0], from[1], 1);
        await B.mouse("mouseMoved", from[0], from[1] + 6, 1);
        await B.mouse("mouseMoved", at[0], at[1], 1);
        await B.mouse("mouseReleased", at[0], at[1], 0);
        await B.sleep(300);
        if (sent("TryAssignDeviceFromSidebarDrop").length + sent("OnSidebarCardDrop").length !== before)
            throw new Error("a pill let go over the title sent a call");
        out.notes.push("a pill let go over the page's title sent nothing");

        // Two picked rows onto the second pill: a click picks the device,
        // a Ctrl click adds another row, and a drag of the first carries
        // both, the dragged one first (xaml.cs 1212-1219).
        var other = list(vm.Devices).filter(function (r) { return r && r !== device && r.IsHiddenFromList !== true && rowElOf(r) && box(rowElOf(r)).height > 0; })[0];
        if (!other) {
            out.skipped.push("two picked rows: the list shows no second device");
        } else {
            B.step("two picked rows onto the second pill");
            if (uses(second, other)) throw new Error("slot " + second + " holds the second device before its drag");
            await rowsAtRest();
            var one = middle(rowElOf(device).querySelector(".dv-namecell") || rowElOf(device));
            await B.mouse("mouseMoved", one[0], one[1], 0);
            await B.mouse("mousePressed", one[0], one[1], 1);
            await B.mouse("mouseReleased", one[0], one[1], 0);
            var two = middle(rowElOf(other).querySelector(".dv-namecell") || rowElOf(other));
            await B.mouse("mouseMoved", two[0], two[1], 0, 2);
            await B.mouse("mousePressed", two[0], two[1], 1, 2);
            await B.mouse("mouseReleased", two[0], two[1], 0, 2);
            await B.waitFor(function () {
                var p = list(M.root().Devices.PickedDevices);
                return p.length === 2 && p.indexOf(device) >= 0 && p.indexOf(other) >= 0;
            }, 5000, "the two rows picked");
            before = sent("OnSidebarCardDrop").length;
            await B.dragHold(true);
            holding = true;
            one = middle(rowElOf(device).querySelector(".dv-namecell") || rowElOf(device));
            await B.mouse("mouseMoved", one[0], one[1], 0);
            await B.mouse("mousePressed", one[0], one[1], 1);
            window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: one[0] + 8, y: one[1], button: "left", buttons: 1, clickCount: 0 }));
            await B.sleep(60);
            window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: one[0] + 16, y: one[1] + 4, button: "left", buttons: 1, clickCount: 0 }));
            var card2 = await B.waitFor(function () { return document.querySelector(".dv-dragcard"); }, 3000, "the two rows' drag card");
            var count = card2.querySelector(".dv-dragcount");
            if (!count || count.textContent !== "2") throw new Error("the drag of two picked rows shows the count " + (count ? count.textContent : "none"));
            var q = on(pillOf(second), 0.5);
            await B.dragEvent("dragEnter", q[0], q[1]);
            await B.dragEvent("dragOver", q[0], q[1]);
            if (lit().length !== 1 || lit()[0] !== pillOf(second)) throw new Error("the second pill does not wear the edge alone under the two rows");
            await B.dragEvent("drop", q[0], q[1]);
            await release(q[0], q[1]);
            await B.dragHold(false);
            holding = false;
            var both = sent("OnSidebarCardDrop").slice(before);
            if (both.length !== 1 || both[0].arg.PadIndex !== second || list(both[0].arg.Devices).length !== 2
                || !refersTo(both[0].arg.Devices[0], device) || !refersTo(both[0].arg.Devices[1], other))
                throw new Error("the drop of two rows sent " + both.length + " OnSidebarCardDrop with "
                    + (both[0] ? list(both[0].arg.Devices).length : 0) + " devices");
            await B.waitFor(function () { return uses(second, other); }, 8000, "slot " + second + "'s MappedDevices to hold the second device");
            if (!uses(second, device)) throw new Error("the drop of two rows took the first device off slot " + second);
            out.notes.push("two picked rows dragged by the first onto the pill of slot " + second + " showed the count 2, sent OnSidebarCardDrop with both, the dragged one first, and the box put the second device on that controller");
        }
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (holding) {
                try { window.cdpDrag(JSON.stringify({ type: "dragCancel", x: 0, y: 0 })); } catch (err) { /* no drag held */ }
                await release(0, 0);
                await B.dragHold(false);
            }
            if (asked) asked.stop();
            // The box keeps the pick for the next page.
            if (M.root() && M.root().Devices) M.invoke(M.root().Devices, "SetPicked", null);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (a, b) { return b - a; });
            for (var k = 0; k < left.length; k++) {
                var i = left[k];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i });
                await B.waitFor(function () { return !S.navItemOf(i); }, 10000, "slot " + (i + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
