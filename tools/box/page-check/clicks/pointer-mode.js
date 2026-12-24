// Checks on a box that the IR pointer runs as FPS Mouse alone.
// Every slot's PointerMode reads FpsMouse, whatever its setting
// holds. A set of another mode or of no mode leaves FpsMouse, and so do
// Reset Pointer Mode and the IR Pointer card's reset (PadViewModel.cs
// 6998 at bb59658c8 in the box's slice, 7075 and 7098-7106). The box sends a set member
// back with the value it holds (model/Channel.cs Set), so the page's copy
// reads FpsMouse again as well.
//
// The run sets FPS Speed to SPEED before the card's reset, so the reset
// has a value to take back to 35, and sets it again at the end. PadForge
// copies it into the setting of the slot's selected device
// (InputService.cs 8002), and the box copies no mode beside it (8001 is
// left out of its slice), so the setting's own mode stays as it was. The
// run's caller reads which lines of PadForge.xml changed.
//
// The run takes the first slot the box lists, or makes slot 1 as Add a
// Controller's Xbox tile does when the box lists none (MainWindow.xaml.cs
// 6264-6281) and deletes it at the end. On a slot it did not make, it
// leaves FPS Speed at SPEED and the card's other values at their defaults,
// so the caller restores the settings file afterward.
//
// The IR Pointer card draws only for a device with an IR camera, so the
// run sets and reads the slot's model through the page's channel and
// clicks nothing. It writes no records. The notes name no slot or device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var PAGE = "Views/PadPage.xaml";
    var out = B.result(PAGE);
    var MODE = "FpsMouse", SPEED = 47;
    var pad = null, made = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function now() { return M.byId(pad.$id); }
    function padAt(root, index) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === index; })[0] || null;
    }
    async function boxHolds(what, want) {
        var f = await B.fresh();
        var o = f.obj(pad.$id);
        if (!o) throw new Error("a fresh connection holds no slot " + what);
        for (var k in want) {
            if (o[k] !== want[k]) throw new Error("a fresh connection reads " + k + " " + text(o[k]) + ", not " + text(want[k]) + ", " + what);
        }
    }
    async function pageHolds(what, want) {
        await B.waitFor(function () {
            for (var k in want) if (now()[k] !== want[k]) return false;
            return true;
        }, 5000, "the page's copy of " + Object.keys(want).join(" and ") + " " + what);
    }

    try {
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        var pads = list(root.Pads).filter(Boolean);
        var f0 = await B.fresh();
        var modes = pads.map(function (p) { var o = f0.obj(p.$id); return o ? o.PointerMode : undefined; });
        out.notes.push("the box lists " + pads.length + " slots, whose PointerMode reads " + text(modes));
        modes.forEach(function (m) {
            if (m !== MODE) throw new Error("a listed slot's PointerMode reads " + text(m) + ", not " + text(MODE));
        });
        if (pads.length) {
            pad = pads.slice().sort(function (a, b) { return a.PadIndex - b.PadIndex; })[0];
        } else {
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad = await B.waitFor(function () { return padAt(M.root(), 0); }, 10000, "slot 1 on the graph");
            made = true;
            out.notes.push("the run made slot 1");
        }
        await pageHolds("at the start", { PointerMode: MODE });
        await boxHolds("at the start", { PointerMode: MODE });

        var tried = ["Mouse", "Mouse43", "Mouse169", ""];
        for (var i = 0; i < tried.length; i++) {
            var what = "after a set of " + text(tried[i]);
            M.set(now(), "PointerMode", tried[i]);
            await B.sleep(400);
            await pageHolds(what, { PointerMode: MODE });
            await boxHolds(what, { PointerMode: MODE });
        }
        out.notes.push("sets of " + text(tried) + " each left " + text(MODE) + " on the page and on a fresh connection");

        M.invoke(now(), "ResetPointerModeCommand");
        await B.sleep(400);
        await boxHolds("after Reset Pointer Mode", { PointerMode: MODE });
        M.set(now(), "PointerFpsSpeed", SPEED);
        await pageHolds("after the first set of FPS Speed", { PointerFpsSpeed: SPEED });
        await boxHolds("after the first set of FPS Speed", { PointerFpsSpeed: SPEED, PointerMode: MODE });
        M.invoke(now(), "ResetIrPointerCardCommand");
        await B.waitFor(function () { return now().PointerFpsSpeed === 35; }, 5000, "FPS Speed 35 after the card's reset");
        await boxHolds("after the card's reset", { PointerMode: MODE, PointerFpsSpeed: 35 });
        out.notes.push("Reset Pointer Mode and the card's reset each left " + text(MODE) + ", and the card's reset took FPS Speed from " + SPEED + " to 35");

        M.set(now(), "PointerFpsSpeed", SPEED);
        await pageHolds("after the set of FPS Speed", { PointerFpsSpeed: SPEED, PointerMode: MODE });
        await boxHolds("after the set of FPS Speed", { PointerFpsSpeed: SPEED, PointerMode: MODE });
        // PadForge saves a changed FPS Speed (MainWindow.xaml.cs 1640) after
        // the next copy into the setting: time for both before the caller reads
        // PadForge.xml.
        await B.sleep(made ? 0 : 3000);
        out.notes.push("FPS Speed reads " + SPEED + " on a fresh connection" + (made ? "" : ", left so on the slot for the caller"));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (made) {
            try {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padAt(M.root(), 0); }, 10000, "the slot's delete");
                var f9 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + list((f9.obj(M.root().$id) || {}).Pads).length + " pads");
            } catch (e2) {
                out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e2 && e2.message || e2);
                out.ok = false;
            }
        }
    }
    if (!out.ok) out.records = [];
    return out;
})();
