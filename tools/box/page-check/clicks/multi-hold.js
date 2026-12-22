// Makes one or more controllers holding the test pad, each of a set type, as
// the Home page's Add a Controller does (CreateController), and a Keyboard +
// Mouse one with its halves on set HIDMaestro profiles as its device pickers
// set them (KbmSlotConfig). It keeps them for a set time while the PC reads
// the device the box presents, notes each slot's largest raw motor values
// and when they rose and fell, then deletes them. A new slot is the one whose
// pad index was not there before. --set '{"slots":[{"type":"Nintendo"},
// {"type":"KeyboardMouse","keyboard":"hp-usb-keyboard","mouse":
// "apple-pro-mouse"}],"secs":60}'. With {"name":N} the controllers hold the
// device whose row carries the name N, such as the wheel stand-in, in place
// of the test pad. Prints booleans, types, times, motor values and pad
// indexes only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var out = B.result("Views/HomePage.xaml");
    var args = window.__boxClick || {}, made = [];
    function slots() { return ((M.root().Live || {}).Slots || []).filter(Boolean); }
    function stamp() { return new Date().toTimeString().slice(0, 8); }
    function slotAt(idx) { return slots().filter(function (s) { return s.PadIndex === idx; })[0]; }
    try {
        var specs = Array.isArray(args.slots) ? args.slots : [{ type: "Extended" }];
        B.deadline(((args.secs || 40) + 60 + 40 * specs.length) * 1000);
        await B.waitFor(function () { var r = M.root(); return r && r.Live && r.Live.Engine; }, 20000, "the graph");
        var want = typeof args.name === "string" && args.name ? args.name : null;
        var pad = await B.waitFor(function () {
            return (M.root().Live.Devices || []).filter(function (d) {
                if (!d || d.IsOnline === false || !d.InstanceGuid) return false;
                return want ? d.ProductName === want : /Xbox/.test((d.DeviceName || "") + " " + (d.ProductName || ""));
            })[0];
        }, 15000, want ? "the named device among the devices" : "the test pad among the devices");
        for (var i = 0; i < specs.length; i++) {
            var spec = specs[i], had = slots().map(function (s) { return s.PadIndex; });
            M.invoke(M.root(), "CreateController", { Type: spec.type, Device: pad.InstanceGuid });
            var slot = await B.waitFor(function () {
                return slots().filter(function (s) { return had.indexOf(s.PadIndex) < 0; })[0];
            }, 15000, "slot " + i);
            made.push(slot.PadIndex);
            if (spec.type === "KeyboardMouse") {
                var cfg = await B.waitFor(function () { var p = S.padOf(slot.PadIndex); return p && p.KbmConfig; }, 10000, "the Keyboard + Mouse config");
                M.set(cfg, "KeyboardDevice", spec.keyboard || "");
                M.set(cfg, "MouseDevice", spec.mouse || "");
                await B.waitFor(function () {
                    var c = S.padOf(slot.PadIndex).KbmConfig;
                    return c && c.KeyboardDevice === (spec.keyboard || "") && c.MouseDevice === (spec.mouse || "");
                }, 10000, "the halves' picks");
            }
            await B.waitFor(function () { var s = slotAt(slot.PadIndex); return s && s.IsVirtualControllerConnected === true; }, 25000, "slot " + i + "'s virtual controller");
            out.notes.push("slot " + i + ": " + spec.type + ", pad index " + slot.PadIndex + ", connected at " + stamp());
            await B.sleep(5000);
        }
        out.notes.push("hold start " + stamp());
        var mot = made.map(function () { return { l: 0, r: 0, on: null, off: null }; }), t0 = Date.now();
        while (Date.now() - t0 < (args.secs || 40) * 1000) {
            for (var k = 0; k < made.length; k++) {
                var vm = (M.root().Pads || [])[made[k] | 0], m = mot[k];
                if (!vm) continue;
                var l = +vm.RawLeftMotorDisplay || 0, r = +vm.RawRightMotorDisplay || 0;
                if (l > m.l) m.l = l;
                if (r > m.r) m.r = r;
                if ((l > 0 || r > 0) && m.on === null) m.on = stamp();
                if (m.on !== null && m.off === null && l === 0 && r === 0) m.off = stamp();
            }
            await B.sleep(50);
        }
        mot.forEach(function (m, k) {
            out.notes.push("pad index " + made[k] + " raw motors: max left " + m.l.toFixed(4) + ", max right " + m.r.toFixed(4) + ", on at " + m.on + ", off at " + m.off);
        });
        out.notes.push("hold end " + stamp() + ", connected " + made.map(function (idx) { var s = slotAt(idx); return s ? s.IsVirtualControllerConnected : "gone"; }).join(" "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        for (var j = made.length - 1; j >= 0; j--) {
            var gone = made[j];
            if (!slotAt(gone)) continue;
            M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: gone });
            try {
                await B.waitFor(function () { return !slotAt(gone); }, 15000, "the made slot gone");
                out.notes.push("deleted pad index " + gone + " at " + stamp());
            } catch (e2) { out.notes.push("delete of pad index " + gone + " not seen"); }
        }
        out.notes.push("slots left: " + slots().map(function (s) { return "pad " + s.PadIndex + " " + s.OutputType; }).join(", "));
    }
    return out;
})();
