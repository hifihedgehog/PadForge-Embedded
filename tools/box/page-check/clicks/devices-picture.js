// Checks the Devices page's stage picture (DevicesPage.xaml 923-1016) for
// each connected device in the list. PadForge gives the selected device's
// picture by the folder and family StagePictures.ForDevice finds for its
// ids (InputService.cs 4486-4519, StagePictures.cs 91-113), and the box
// sends them as SelectedPictureArt (model/DevicesPicture.cs).
// Each row is picked with the real mouse. Then:
// - SelectedPictureArt is null, or an object with a Folder and a Family.
// - With art, the stage shows a picture within 20 s, the still of the 3D
//   model or the 2D art (pages/devices.js pictureChoice), and the device's
//   kind is hidden, as ShowSelectedKind is false while the stage has a
//   picture or one is on its way (DevicesViewModel.Board.cs 76-78).
// - With none, the kind shows and the stage holds no picture.
// The run says how many rows had art and how many had none, since a full
// check needs one of each: the art going from a folder to null and back
// shows the member follows the pick. The pick the page had at the start is
// picked again at the end.
//
// The notes give counts, kinds and the art's folder and family, which are
// PadForge's names for its art, never a device's name.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var startHash = location.hash, focused = false, vm = null, first = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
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
    async function press(el, what) {
        if (!el) throw new Error("no " + what);
        el.scrollIntoView({ block: "center" });
        await settled(el, what);
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function pick(row, what) {
        var el = rowElOf(row);
        if (!el) throw new Error("no row drawn for " + what);
        await press(el.querySelector(".dv-namecell") || el, what + "'s row");
        await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, what + "'s pick");
    }
    function stageParts() {
        var card = document.querySelector("#page-devices .dv-selected");
        if (!card) return null;
        return { kind: card.querySelector(".dv-stage .dv-stage-kind"), room: card.querySelector(".dv-stage .dv-stage-picture") };
    }
    function arrived(room) {
        var arts = room ? room.querySelectorAll(".dv-picture-art") : [];
        for (var i = 0; i < arts.length; i++) if (arts[i].style.visibility !== "hidden") return arts[i];
        return null;
    }
    function artOk(a) {
        return a === null || a === undefined
            || (typeof a === "object" && typeof a.Folder === "string" && a.Folder.length > 0 && typeof a.Family === "string" && a.Family.length > 0);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/devices";
        vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices && Array.isArray(r.Devices.Devices) ? r.Devices : null; }, 20000, "Root.Devices");
        await B.sleep(1500);
        first = vm.SelectedDevice || null;
        var rows = list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.IsHiddenFromList !== true && rowElOf(r); });
        if (rows.length === 0) throw new Error("no connected device is drawn in the list");
        var withArt = 0, without = 0, results = [], prevEl = null, prevKey = null;
        // Each row once, then the first one again, so the art changes on
        // every pick where the rows differ.
        var order = rows.slice(0, 8);
        if (order.length > 1) order.push(order[0]);
        for (var i = 0; i < order.length; i++) {
            var row = order[i], what = "row " + rows.indexOf(row);
            // The row's kind and whether it has ids, never its name.
            var tag = what + " (" + (typeof row.DeviceTypeKey === "string" ? row.DeviceTypeKey : "no kind") + (row.HasVidPid === true ? ", ids" : ", no ids") + ")";
            B.step("pick " + what);
            await pick(row, what);
            // The box sends the art with the pick's own change or just after.
            await B.sleep(1200);
            var art = vm.SelectedPictureArt;
            if (!artOk(art)) throw new Error("SelectedPictureArt for " + what + " is not null or a Folder and a Family");
            var parts = stageParts();
            if (!parts || !parts.kind || !parts.room) throw new Error("the selected card has no stage");
            if (art) {
                // A new art draws a new picture, and the one before leaves
                // the stage when it comes (pages/devices.js arrive).
                var key = art.Folder + "|" + art.Family, fresh = key !== prevKey;
                var p = await B.waitFor(function () {
                    var el = arrived(parts.room);
                    return el && (!fresh || (el !== prevEl && !(prevEl && prevEl.isConnected))) ? el : null;
                }, 20000, "the picture of " + what);
                if (parts.room.querySelectorAll(".dv-picture-art").length !== 1) throw new Error("the stage of " + what + " holds more than one picture");
                prevEl = p;
                prevKey = key;
                if (!parts.kind.hidden) throw new Error("the kind shows beside the picture of " + what);
                var kind = p.querySelector("img.dv-still") ? "3d" : p.classList.contains("flat") ? "2d" : "unknown";
                if (kind === "unknown") throw new Error("the picture of " + what + " is neither a still nor 2D art");
                withArt++;
                results.push(tag + ": " + art.Folder + "/" + art.Family + ", " + kind + ", kind hidden");
            } else {
                await B.waitFor(function () { return !parts.kind.hidden; }, 4000, "the kind of " + what + " to show");
                if (arrived(parts.room)) throw new Error("a picture stands on the stage of " + what + ", which has no art");
                if (!shown(parts.kind)) throw new Error("the kind of " + what + " is not drawn");
                without++;
                prevEl = null;
                prevKey = null;
                results.push(tag + ": no art, kind shown");
            }
        }
        out.notes.push(rows.length + " connected rows, " + (order.length) + " picks: " + withArt + " with art, " + without + " with none");
        results.forEach(function (r) { out.notes.push(r); });
        if (withArt === 0 || without === 0) out.notes.push("only " + (withArt ? "rows with art" : "rows with none") + " were picked, so the change between the two was not seen");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (first && rowElOf(first) && vm.SelectedDevice !== first) await pick(first, "the first pick");
            if (focused) await B.focusPage(false);
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
