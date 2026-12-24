// Checks Home's first-run panel (Views/HomePage.xaml 475-573) through the
// page on a box, the way a buyer starts. While no virtual controller
// exists, Home shows the panel in place of the rest of Home, with the game
// controller the box sees (FirstRunDeviceGuid and FirstRunDeviceName,
// DashboardViewModel.FirstRun.cs 47-126) and the three common types
// (FirstRunTypes, 543, each a FirstRunTypeTile, 436-437). The Xbox tile's
// FirstRunTile_Click raises FirstRunTypeChosen, which makes
// the controller with that device (MainWindow.xaml.cs 2416 at bb59658c8). The run reads
// on a fresh connection that the box made slot 1 with the device the panel
// named.
//
// It needs a box that lists no controller and a connected game controller,
// such as the uinput pad (tools/linux-probe/uinput-series.c) on a fresh
// box. With "holdMs" in --set it keeps slot 1 that long before its
// clean-up, so the host's side can be read while the box presents it, and
// with "keep": true it leaves slot 1 in place. The notes name no device:
// they give counts, indexes and times only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/HomePage.xaml");
    var EMPTY = "00000000-0000-0000-0000-000000000000";
    var asked = null, made = false, startHash = location.hash, t0 = Date.now();

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : ""; }
    function guidOf(v) { return text(v).toLowerCase(); }
    function deref(f, v) {
        if (!v || typeof v !== "object" || v.$ref === undefined) return v;
        return f ? f.obj(v.$ref) : M.byId(v.$ref);
    }
    function padAt(root, index) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === index; })[0] || null;
    }
    function engineOf(root) { var l = root && root.Live; return l && l.Engine; }
    function seconds() { return Math.round((Date.now() - t0) / 1000) + " s"; }
    function shown(el) { return el && el.getBoundingClientRect().height > 0 ? el : null; }
    function carries(f, pad, guid) {
        return list(deref(f, pad && pad.MappedDevices)).some(function (d) {
            d = deref(f, d);
            return d && guidOf(d.InstanceGuid) === guid;
        });
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { var r = M.root(); return engineOf(r) && r; }, 20000, "the graph with the engine");
        var count = list(root.Pads).length;
        out.notes.push("the box lists " + count + " controllers at the start");
        if (count !== 0) throw new Error("the box already lists a controller, so Home shows no first-run panel");
        if (location.hash !== "#/home") location.hash = "#/home";

        // The panel with the device the box sees.
        B.step("the first-run panel");
        var engine = await B.waitFor(function () {
            var e = engineOf(M.root()), g = guidOf(e && e.FirstRunDeviceGuid);
            return g && g !== EMPTY ? e : null;
        }, args.deviceMs || 30000, "a device on the first-run panel (it needs a connected game controller)");
        var guid = guidOf(engine.FirstRunDeviceGuid);
        var card = await B.waitFor(function () { return shown(document.querySelector(".home-first-card.device")); }, 8000, "the panel's device card");
        var f1 = await B.fresh(), e1 = f1.obj(engine.$id);
        if (!e1 || guidOf(e1.FirstRunDeviceGuid) !== guid) throw new Error("a fresh connection names another device on the panel");
        if (!text(e1.FirstRunDeviceName)) throw new Error("the box names no device on the panel");
        var title = card.querySelector(".home-first-title");
        if (!title || title.textContent !== text(e1.FirstRunDeviceName)) throw new Error("the card's title differs from the box's FirstRunDeviceName");
        if (!shown(card.querySelector(".home-first-connected"))) throw new Error("the card does not say the device is connected");
        var tiles = document.querySelectorAll(".home-first-types .type-tile");
        if (tiles.length !== 3) throw new Error("the panel draws " + tiles.length + " type tiles, not 3");
        out.notes.push("the panel showed a connected device at " + seconds());

        // The Xbox tile, the first of FirstRunSet.
        asked = B.asks(["CreateController"]);
        B.click(tiles[0], "the Xbox tile");
        made = true;
        B.step("slot 1");
        var pad = await B.waitFor(function () { return padAt(M.root(), 0); }, 15000, "slot 1 on the graph");
        await B.waitFor(function () { return carries(null, padAt(M.root(), 0), guid); }, 10000, "the panel's device on slot 1");
        var creates = asked.got.filter(function (g) { return g.command === "CreateController"; });
        if (creates.length !== 1 || !creates[0].arg || creates[0].arg.Type !== "Xbox" || guidOf(creates[0].arg.Device) !== guid)
            throw new Error("the tile sent " + creates.length + " CreateController calls, not one for the Xbox type with the panel's device");
        var f2 = await B.fresh(), p2 = f2.obj(pad.$id);
        if (!p2 || !carries(f2, p2, guid)) throw new Error("a fresh connection does not list the panel's device on slot 1");
        out.notes.push("slot 1 listed the panel's device at " + seconds());
        out.records.push({ line: 437, check: "The first-run panel's Xbox tile runs CreateController for the Xbox type with the device the panel names, and the box makes slot 1 with that device, read on a fresh connection" });

        if (args.holdMs) {
            B.step("the hold");
            await B.sleep(args.holdMs);
            out.notes.push("slot 1 was held until " + seconds());
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (asked) asked.stop();
            if (made && !args.keep && padAt(M.root(), 0)) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padAt(M.root(), 0); }, 10000, "slot 1's delete");
            }
            location.hash = startHash;
            var f3 = await B.fresh(), r3 = f3.obj(M.root().$id) || {};
            out.notes.push("clean-up: a fresh connection lists " + list(r3.Pads).length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
