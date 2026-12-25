// Checks the controllers' pictures on the Profiles page (Views/
// ProfilesPage.xaml 94-110): each controller of each card shows its picture,
// the still of its 3D model in the 3D view and the 2D art the box makes in
// the 2D view (InputService.PictureOf 4361-4380, pages/profiles.js
// pictureOf), or its type's symbol for a type with no body
// (StagePictures.HasBody, 130-135). The run makes an Xbox, a PlayStation
// and a MIDI controller with no device where the box lists none of the
// type, opens Profiles in the 3D view, turns the view to 2D and back, and
// checks each time that every card's shown stills have the picture the view
// calls for, whole in its room 8 and 6 from the stage's edge, with the
// symbol hidden beside it, and that the MIDI controller shows the symbol
// and no picture. A picture made for the first time fades in and never
// falls back. It deletes what it made and puts the view back. Copy the
// settings first and put them back after. The notes give counts and types
// only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ProfilesPage.xaml");
    var made = [], viewWas = null, startHash = location.hash;
    function list(v) { return Array.isArray(v) ? v : []; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    async function setView(flat) {
        if ((settings().Use2DControllerView === true) === flat) return;
        M.set(settings(), "Use2DControllerView", flat);
        await B.waitFor(function () { return (settings().Use2DControllerView === true) === flat; }, 8000, "Use2DControllerView " + flat);
    }
    // The controllers a card shows, with the box's own for each, in order.
    function stills() {
        var found = [];
        var items = list(settings().ProfileItems);
        Array.prototype.forEach.call(document.querySelectorAll("#page-profiles .pr-card"), function (card, i) {
            var ctls = list(items[i] && items[i].Controllers);
            Array.prototype.forEach.call(card.querySelectorAll(".pr-still"), function (el, k) {
                if (shown(el)) found.push({ el: el, ctl: ctls[k] });
            });
        });
        return found;
    }
    function hasBody(ctl) {
        if (ctl.Type === "Xbox" || ctl.Type === "PlayStation") return true;
        return (ctl.Type === "Nintendo" || ctl.Type === "Extended") && window.BoxModel3D.assetFolders(ctl.PresetId, ctl.Type).dedicated;
    }
    async function check(flat) {
        await setView(flat);
        var says = flat ? "2D" : "3D", all = null;
        await B.waitFor(function () {
            all = stills();
            return all.length > 0 && all.every(function (s) {
                if (!hasBody(s.ctl)) return true;
                var img = s.el.querySelector("img.pr-picture"), src = img && img.getAttribute("src");
                return src && img.complete && img.naturalWidth > 0 && img.style.visibility !== "hidden" && (src.indexOf("/picture/") === 0) === flat;
            });
        }, 60000, "every controller's " + says + " picture");
        await B.sleep(400);
        var types = {}, wrong = [];
        all.forEach(function (s) {
            var imgs = s.el.querySelectorAll("img.pr-picture"), symbol = s.el.querySelector(".pr-symbol"), key = String(s.ctl.Type);
            types[key] = (types[key] || 0) + 1;
            if (!hasBody(s.ctl)) {
                if (imgs.length || !shown(symbol) || s.ctl.HasPicture === true) wrong.push(key + " shows " + imgs.length + " pictures, symbol " + shown(symbol));
                return;
            }
            if (imgs.length !== 1 || shown(symbol)) { wrong.push(key + " shows " + imgs.length + " pictures, symbol " + shown(symbol)); return; }
            var stage = s.el.querySelector(".pr-stage"), a = stage.getBoundingClientRect(), r = imgs[0].getBoundingClientRect(), line = parseFloat(getComputedStyle(stage).borderTopWidth);
            var gap = [r.left - a.left - line, a.right - r.right - line, r.top - a.top - line, a.bottom - r.bottom - line];
            if ([8, 8, 6, 6].some(function (g, i) { return Math.abs(gap[i] - g) > 0.6; })) wrong.push(key + "'s picture stands " + gap.map(function (g) { return Math.round(g * 10) / 10; }).join(",") + " from its stage");
            if (getComputedStyle(imgs[0]).objectFit !== "contain") wrong.push(key + "'s picture is not fit whole");
            if (typeof s.ctl.Picture !== "string") wrong.push(key + " has no 2D art from the box");
        });
        if (wrong.length) throw new Error(says + ": " + wrong.slice(0, 4).join(", "));
        out.notes.push(says + ": " + all.length + " controllers on " + document.querySelectorAll("#page-profiles .pr-card").length + " cards " + JSON.stringify(types) + ", each with the picture its view calls for or its symbol");
    }

    try {
        if (!B || !M || !window.BoxModel3D || !window.BoxShell) throw new Error("the kit, the page's model, the 3D viewer or the shell is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { var r = M.root(); return r && Array.isArray(r.Pads) && r.Main && r.Main.Settings && Array.isArray(r.Main.Settings.ProfileItems) && r; }, 20000, "the graph");
        viewWas = settings().Use2DControllerView === true;
        B.step("the controllers");
        var types = ["Xbox", "PlayStation", "Midi"];
        for (var i = 0; i < types.length; i++) {
            var before = list(M.root().Pads).map(function (p) { return p.PadIndex; });
            if (list(M.root().Pads).some(function (p) { return p.OutputType === types[i]; })) continue;
            window.BoxShell.expectMove(false);
            M.invoke(root, "CreateController", { Type: types[i], Device: null });
            var pad = await B.waitFor(function () { return list(M.root().Pads).filter(function (p) { return before.indexOf(p.PadIndex) < 0; })[0]; }, 10000, "a " + types[i] + " controller");
            made.push(pad.PadIndex);
            // The box opens each new controller's page and the page follows,
            // as after Add a Controller. The box gives the cards their
            // pictures as Profiles opens (InputService.cs 4397-4407), so
            // Profiles comes after those moves.
            await B.waitFor(function () { return location.hash === "#/pad/" + (pad.PadIndex + 1); }, 10000, "the new controller's page");
        }
        // It fades in once, and the watch begins before the page opens.
        var fade = B.fadesIn(function () {
            return Array.prototype.filter.call(document.querySelectorAll("#page-profiles .pr-picture"), function (p) { return p.getAnimations().length === 1; })[0];
        }, "a card's picture");
        fade.catch(function () { });
        location.hash = "#/profiles";
        await B.waitFor(function () { return stills().length >= types.length; }, 15000, "the cards' controllers");
        out.notes.push(await fade);
        B.step("3D");
        await check(false);
        B.step("2D");
        await check(true);
        B.step("3D again");
        await check(false);
        out.notes.push("each picture stands whole in a room 8 from its stage's sides and 6 from its top and foot, and the type's symbol shows for the MIDI controller alone, which has no picture");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (viewWas !== null) await setView(viewWas);
            for (var k = made.length - 1; k >= 0; k--) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made[k] });
                await B.waitFor(function () { return !list(M.root().Pads).some(function (p) { return p.PadIndex === made[k]; }); }, 10000, "a controller's delete");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ", " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
