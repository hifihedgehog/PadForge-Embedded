// Drags a device's row with events made here, takes the row out of the page
// while the drag runs, and moves the mouse, as after a drag whose dragend
// never reaches the page: a browser raises none on a row that has left it,
// and Firefox none on a row that has moved in it. The drag's card then goes,
// a narrow page's pane closes, and the next drag starts (pages/devices.js,
// startCard, and shell/shell.js, dragGone). A move with the button still
// held, which Safari lets arrive after a drag's start, ends nothing. A drag
// that is let go in the usual way still ends with its dragend. The rows are
// those of the box's merged keyboards and mice, which are always there.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/DevicesPage.xaml.cs"), startHash = location.hash, vm = null, view = null;

    function q(sel) { return document.querySelector(sel); }
    function check(ok, why) { if (!ok) throw new Error(why); }
    function paneOpen() { return q("#tb-pane").getAttribute("aria-expanded") === "true"; }
    async function start() {
        var row = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-row"), function (r) { return /\(Merged\)/.test(r.textContent); })[0];
        }, 8000, "the row of the merged keyboards");
        var r = row.getBoundingClientRect(), x = r.left + 60, y = r.top + r.height / 2;
        var at = { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: 1 };
        row.dispatchEvent(new MouseEvent("mousedown", at));
        row.dispatchEvent(new DragEvent("dragstart", Object.assign({ dataTransfer: new DataTransfer() }, at)));
        check(q(".dv-dragcard"), "the drag shows no card");
        return row;
    }
    function gone(row) {
        // The row leaves as the box's new lists leave it out.
        view = vm.MainView;
        M.receive({ op: "change", id: vm.$id, prop: "MainView", value: [] });
        return B.waitFor(function () { return !row.isConnected; }, 3000, "the row to leave the page");
    }
    function move(buttons) {
        document.body.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: 10, clientY: 10, buttons: buttons }));
    }
    function back() {
        if (view) M.receive({ op: "change", id: vm.$id, prop: "MainView", value: view });
        view = null;
    }

    try {
        await B.waitFor(function () { return M.root() && M.root().Devices; }, 20000, "the devices");
        vm = M.root().Devices;
        location.hash = "#/devices";
        await B.sleep(800);
        var row = await start();
        await B.sleep(50);
        await gone(row);
        check(q(".dv-dragcard"), "the card left before the drag was over");
        move(1);
        check(q(".dv-dragcard"), "a move with the button held ended the drag");
        move(0);
        check(!q(".dv-dragcard"), "the drag's card stays on the page");
        back();
        row = await start();
        row.dispatchEvent(new DragEvent("dragend", { bubbles: true }));
        check(!q(".dv-dragcard"), "dragend left the card");
        out.records.push({ line: 1266, check: "The drag's card goes though its row left the page, and the next drag starts" });

        await B.viewSize(600, 900);
        row = await start();
        await B.waitFor(paneOpen, 3000, "the pane to open");
        await gone(row);
        move(1);
        check(paneOpen(), "a move with the button held closed a narrow page's pane");
        document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        check(!paneOpen(), "a narrow page's pane stays open");
        out.records.push({ line: 1266, check: "A narrow page's pane closes though the dragged row left the page" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        back();
        await B.viewSize().catch(function () { });
        location.hash = startHash;
    }
    if (!out.ok) out.records = [];
    return out;
})()
