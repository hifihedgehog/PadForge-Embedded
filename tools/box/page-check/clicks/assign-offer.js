// Checks the pad page's assignment offer (Views/PadPage.xaml 2826-2866) on
// a box. The box offers a connected controller to the open pad page only
// when that slot has no device, unless the controller is new since start
// (InputService.cs 5840-5848, 5950-5986), so the run makes empty slots as
// Add a Controller's Xbox tile does (MainWindow.xaml.cs 6264-6281) and
// opens their pages. On slot 2 it clicks Assign: the box clears the offer
// and assigns the offered device to slot 2 as well (1038-1042,
// DeviceService.cs 82-117, SettingsManager.cs 725-735). On slot 3 it clicks
// Not Now: the box clears the offer and offers that device on slot 3 no
// more for the rest of its session (InputService.cs 5961, 5991-5995). With
// "replug": true in --set, it waits on slot 3's offer while the pad is
// unplugged and plugged in again by hand: the box retires the offer when
// its device goes offline and raises it again when it returns
// (5923-5930, 5950-5986). Slots 3 and 2 are deleted at the end, whatever
// happened before. The notes name no slot or device: they give counts,
// indexes and times only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var EMPTY = "00000000-0000-0000-0000-000000000000";
    var ASSIGN = "Assign", NOT_NOW = "Not Now";   // Pad_AssignOffer_Assign and _Dismiss, Strings.resx 5545-5546
    var asked = null, startHash = location.hash, t0 = Date.now(), absent = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : ""; }
    function padAt(root, index) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === index; })[0] || null;
    }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function deref(f, v) {
        if (!v || typeof v !== "object" || v.$ref === undefined) return v;
        return f ? f.obj(v.$ref) : M.byId(v.$ref);
    }
    function band() { return document.querySelector(".pad-offer"); }
    function offered(index) {
        var p = padAt(M.root(), index);
        return p && p.HasAssignOffer === true ? p : null;
    }
    function bandShown() {
        var b = band();
        return b && !b.hidden && b.getBoundingClientRect().height > 0 ? b : null;
    }
    function guidOf(v) { return text(v).toLowerCase(); }
    function carries(f, pad, guid) {
        return list(deref(f, pad && pad.MappedDevices)).some(function (d) {
            d = deref(f, d);
            return d && guidOf(d.InstanceGuid) === guid;
        });
    }
    function seconds() { return Math.round((Date.now() - t0) / 1000) + " s"; }
    function sent(command) {
        return asked.got.filter(function (g) { return g.command === command; });
    }

    // An empty slot made as the Xbox tile makes one, at the lowest free
    // index (DeviceService.cs 420-422), and its page, opened once the
    // sidebar lists the slot, since the shell sends a pad page the sidebar
    // does not list to Home (shell.js, leaveGonePad).
    async function makeSlot(index, what) {
        B.step(what);
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        var p = await B.waitFor(function () {
            return window.BoxShell.navItemOf(index) && padAt(M.root(), index);
        }, 10000, what + " on the graph and in the sidebar");
        location.hash = "#/pad/" + (index + 1);
        return p;
    }

    // The box's offer on the open slot against the page's band, read on a
    // fresh connection: shown, the words of AssignOfferText (2852), and
    // Assign and Not Now, each enabled while the box offers its command.
    async function shown(index, what, ms) {
        B.step("the offer on " + what);
        var p = await B.waitFor(function () { return offered(index); }, ms || 15000,
            "the box's offer on " + what + " (none comes before the box's first device walk after its start, InputService.cs 5870-5886)");
        var b = await B.waitFor(bandShown, 5000, "the band on " + what);
        if (location.hash !== "#/pad/" + (index + 1)) throw new Error("the page left " + what + " before its offer showed");
        var f = await B.fresh(), box = f.obj(p.$id);
        if (!box || box.HasAssignOffer !== true) throw new Error("a fresh connection holds no offer on " + what);
        var guid = guidOf(box.AssignOfferGuid);
        if (!guid || guid === EMPTY) throw new Error("the box's offer on " + what + " names no device");
        if (!text(box.AssignOfferText)) throw new Error("the box's offer on " + what + " has no words");
        if (b.querySelector(".pad-offer-line").textContent !== text(box.AssignOfferText))
            throw new Error("the band's words on " + what + " differ from the box's AssignOfferText");
        var yes = b.querySelector(".pad-offer-assign"), no = b.querySelector(".pad-offer-dismiss");
        if (!yes || yes.textContent !== ASSIGN || yes.disabled) throw new Error("the band on " + what + " has no enabled Assign");
        if (!no || no.textContent !== NOT_NOW || no.disabled) throw new Error("the band on " + what + " has no enabled Not Now");
        return { pad: p, guid: guid };
    }

    // The offer gone from the open slot, on the page and on a fresh
    // connection.
    async function cleared(index, what, ms) {
        var p = await B.waitFor(function () {
            var q = padAt(M.root(), index);
            return q && q.HasAssignOffer !== true && band() && band().hidden ? q : null;
        }, ms || 8000, "the offer's close " + what);
        var f = await B.fresh(), box = f.obj(p.$id);
        if (!box || box.HasAssignOffer !== false) throw new Error("a fresh connection still holds the offer " + what);
        return f;
    }

    var replugged = false;
    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { var r = M.root(); return padAt(r, 0) && r; }, 20000, "the graph with slot 1");
        var s = settings();
        if (!s || s.AssignOfferEmptySlot !== true) throw new Error("the box's settings do not offer devices on empty slots");
        if (padAt(root, 1) || padAt(root, 2)) throw new Error("slot 2 or slot 3 is already listed");
        absent = [1, 2];
        out.notes.push("slot 1 lists " + list(padAt(root, 0).MappedDevices).length + " devices at the start");
        asked = B.asks(["AcceptAssignOfferCommand", "DismissAssignOfferCommand"]);

        // Assign (2855-2859) on slot 2.
        await makeSlot(1, "slot 2");
        var two = await shown(1, "slot 2");
        out.notes.push("slot 2's offer showed at " + seconds());
        B.click(bandShown().querySelector(".pad-offer-assign"), "Assign");
        var f2 = await cleared(1, "after Assign");
        var accepts = sent("AcceptAssignOfferCommand");
        if (accepts.length !== 1 || accepts[0].id !== two.pad.$id || accepts[0].arg !== undefined)
            throw new Error("Assign sent " + accepts.length + " AcceptAssignOfferCommand calls, not one with no arg on slot 2");
        if (sent("DismissAssignOfferCommand").length) throw new Error("Assign sent a dismissal");
        if (!carries(f2, f2.obj(two.pad.$id), two.guid)) {
            await B.waitFor(function () { return carries(null, padAt(M.root(), 1), two.guid); }, 8000, "the offered device on slot 2");
            f2 = await B.fresh();
            if (!carries(f2, f2.obj(two.pad.$id), two.guid)) throw new Error("a fresh connection does not list the offered device on slot 2");
        }
        // The device on the slot ends the offer there (InputService.cs 5929-5930, 5954-5960).
        if (f2.obj(two.pad.$id).HasAssignOffer !== false) throw new Error("slot 2 holds an offer with the device on it");
        out.records.push({ line: 2855, check: "Assign invokes AcceptAssignOfferCommand on the open empty slot: the box clears the offer and lists the offered device on that slot, read on a fresh connection" });

        // Not Now (2860-2864) on slot 3.
        await makeSlot(2, "slot 3");
        var three = await shown(2, "slot 3");
        out.notes.push("slot 3's offer names " + (three.guid === two.guid ? "the same device" : "another device") + " as slot 2's did");

        // The pad unplugged and plugged in again by hand while slot 3's page
        // is open: the band goes when the box retires the offer and comes
        // back when the box raises it again.
        if (args.replug) {
            B.step("the replug");
            var goneBy = t0 + (args.unplugByMs || 150000);
            await cleared(2, "while the pad is unplugged", Math.max(1000, goneBy - Date.now()));
            out.notes.push("slot 3's offer went at " + seconds());
            var back = await shown(2, "slot 3 after the replug", 60000);
            out.notes.push("slot 3's offer came back at " + seconds() + ", naming " + (back.guid === three.guid ? "the same device" : "another device"));
            three = back;
            replugged = true;
        }

        B.click(bandShown().querySelector(".pad-offer-dismiss"), "Not Now");
        await cleared(2, "after Not Now");
        var dismisses = sent("DismissAssignOfferCommand");
        if (dismisses.length !== 1 || dismisses[0].id !== three.pad.$id || dismisses[0].arg !== undefined)
            throw new Error("Not Now sent " + dismisses.length + " DismissAssignOfferCommand calls, not one with no arg on slot 3");
        if (sent("AcceptAssignOfferCommand").length !== 1) throw new Error("Not Now sent an Assign");

        // The dismissal holds when the page leaves slot 3 and comes back,
        // which runs the box's walk for the open page again (MainWindow.xaml.cs
        // 2675-2678, InputService.cs 5897-5902).
        location.hash = "#/pad/2";
        await B.sleep(2000);
        location.hash = "#/pad/3";
        await B.sleep(4000);
        var f3 = await B.fresh(), again = f3.obj(three.pad.$id);
        if (!again) throw new Error("a fresh connection lists no slot 3 after the return");
        if (again.HasAssignOffer === true && guidOf(again.AssignOfferGuid) === three.guid)
            throw new Error("the box offers the dismissed device on slot 3 again");
        if (again.HasAssignOffer === true) out.notes.push("after Not Now slot 3 offers another device");
        if (carries(f3, again, three.guid)) throw new Error("Not Now put the device on slot 3");
        out.records.push({ line: 2860, check: "Not Now invokes DismissAssignOfferCommand on the open empty slot: the box clears the offer and does not offer that device there again after the page leaves and returns, read on a fresh connection" });

        out.records.push({ line: 2832, check: "The band shows while the box holds an offer for the open slot and hides when the box clears it, read on a fresh connection"
            + (replugged ? ", also when the box retires the offer as the pad is unplugged and raises it again as the pad returns" : "") });
        out.records.push({ line: 2852, check: "The band's words are the box's AssignOfferText, read on a fresh connection" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (asked) asked.stop();
            // Slot 3 first, so that slot 2's delete moves no slot after it.
            for (var k = absent.length - 1; k >= 0; k--) {
                var i = absent[k];
                if (!padAt(M.root(), i)) continue;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i });
                await B.waitFor(function () { return !padAt(M.root(), i); }, 10000, "slot " + (i + 1) + "'s delete");
            }
            location.hash = startHash;
            var f4 = await B.fresh(), r4 = f4.obj(M.root().$id) || {};
            var one = list(r4.Pads).map(function (v) { return deref(f4, v); }).filter(function (p) { return p && p.PadIndex === 0; })[0];
            out.notes.push("clean-up: a fresh connection lists " + list(r4.Pads).length + " pads, and slot 1 lists "
                + (one ? list(deref(f4, one.MappedDevices)).length : "no") + " devices");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
