// Checks how a page connection hears an Adaptive Trigger Effect step's rows
// on a box (Channel.cs). It records
// no page-check units. It makes a macro with the model's own calls, sets
// its step to Adaptive Trigger Effect, and sets the step's
// TriggerEffectKind to catalog entries as the effect picker will
// (PadPage.xaml 15580-15581). For each it reads the rows on the page, on a
// fresh connection, and counts the rows' change messages on the page's own
// connection (tap) and on a second connection (listen), in the change and
// over about 1.5 s idle after it. The macro is removed at the end, whatever
// happened before.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("trigger effect rows on the channel");
    var slot = args.slot || 1, baseline = args.baseline || 0;
    var NAME = "page-check trigger effect rows";
    var pad = null, macro = null, action = null, tap = null, heard = null;
    function list(v) { return Array.isArray(v) ? v : []; }
    function sameObj(a, b) { return !!a && !!b && a.$id !== undefined && a.$id === b.$id; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function inWindow(got, from, to) { return got.filter(function (m) { return m.t >= from && m.t < to; }).length; }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 150000);
        var root = await B.waitFor(function () { var r = M.root(); return padOf(r) && r; }, 20000, "the graph with slot " + slot);
        pad = padOf(root);
        var kinds = list(root.TriggerEffectCatalog && root.TriggerEffectCatalog.Kinds);
        var counts = kinds.map(function (k) { return list(k.Parameters).length; }).join(",");
        out.notes.push("TriggerEffectCatalog.Kinds: " + kinds.length + " kinds, parameter counts " + counts);
        if (kinds.length !== 20 || counts !== "0,2,3,3,4,5,6,4,10,11,0,0,0,0,0,0,0,0,0,0")
            throw new Error("the catalog is not PadForge's: " + kinds.length + " kinds, " + counts);
        if (list(pad.Macros).length !== baseline)
            throw new Error("slot " + slot + " holds " + list(pad.Macros).length + " macros, not " + baseline);

        B.step("the macro");
        var known = new Set(list(pad.Macros).map(function (m) { return m.$id; }));
        M.invoke(M.byId(pad.$id), "AddMacroCommand");
        macro = await B.waitFor(function () {
            var p = M.byId(pad.$id), s = p && p.SelectedMacro;
            return list(p.Macros).length === baseline + 1 && s && typeof s === "object" && !known.has(s.$id) && s;
        }, 8000, "the new macro");
        M.set(macro, "Name", NAME);
        M.invoke(M.byId(macro.$id), "AddActionCommand");
        action = await B.waitFor(function () {
            var m = M.byId(macro.$id), a = list(m && m.Actions)[0];
            return list(m.Actions).length === 1 && a;
        }, 8000, "the new step");
        M.set(action, "Type", "TriggerEffect");
        await B.waitFor(function () { return M.byId(action.$id).IsTriggerEffectType === true; }, 5000, "IsTriggerEffectType");
        var first = M.byId(action.$id);
        out.notes.push("the new step starts at " + (first.TriggerEffectKind && first.TriggerEffectKind.Display)
            + " with " + list(first.TriggerEffectRows).length + " rows");

        heard = await B.listen(action.$id, ["TriggerEffectRows"]);
        tap = B.tap(action.$id, ["TriggerEffectRows"]);
        var steps = [];
        var modes = [16, 0, 1, 17, 0, 13];
        for (var i = 0; i < modes.length; i++) {
            var kind = kinds.filter(function (k) { return k.Mode === modes[i]; })[0];
            if (!kind) throw new Error("no kind with mode " + modes[i]);
            B.step(kind.Display);
            var want = list(kind.Parameters).length;
            var s = { kind: kind.Display, want: want, t0: performance.now() };
            M.set(M.byId(action.$id), "TriggerEffectKind", kind);
            await B.waitFor(function () {
                var a = M.byId(action.$id);
                return sameObj(a.TriggerEffectKind, kind) && list(a.TriggerEffectRows).length === want;
            }, 5000, kind.Display + "'s rows");
            await B.sleep(200);
            s.t1 = performance.now();
            await B.sleep(1000);
            s.t2 = performance.now();
            var f = await B.fresh();
            s.fresh = list(f.get(action.$id, "TriggerEffectRows")).length;
            await B.sleep(500);
            s.t3 = performance.now();
            s.rows = list(M.byId(action.$id).TriggerEffectRows).length;
            steps.push(s);
        }
        var own = tap.stop(), other = heard.stop();
        tap = null; heard = null;
        var bad = [];
        steps.forEach(function (s) {
            var oc = inWindow(own, s.t0, s.t1), xc = inWindow(other, s.t0, s.t1);
            var oi = inWindow(own, s.t1, s.t3), xi = inWindow(other, s.t1, s.t3);
            out.notes.push(s.kind + " (" + s.want + " parameters): rows " + s.rows + ", fresh " + s.fresh
                + "; rows messages in the change: page " + oc + ", second " + xc
                + "; idle and fresh open: page " + oi + ", second " + xi);
            if (s.rows !== s.want || s.fresh !== s.want) bad.push(s.kind + ": rows " + s.rows + ", fresh " + s.fresh);
            if (oc > 1 || xc > 1) bad.push(s.kind + ": more than one rows message in the change");
            if (oi || xi) bad.push(s.kind + ": rows messages while idle");
        });
        if (bad.length) throw new Error(bad.join("; "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        if (tap) tap.stop();
        if (heard) heard.stop();
        if (macro && pad) {
            try {
                var p = M.byId(pad.$id);
                if (!sameObj(p.SelectedMacro, macro)) {
                    M.set(p, "SelectedMacro", macro);
                    await B.waitFor(function () { return sameObj(M.byId(pad.$id).SelectedMacro, macro); }, 5000, "the test macro to be picked");
                }
                M.invoke(M.byId(pad.$id), "RemoveMacroCommand");
                await B.waitFor(function () { return list(M.byId(pad.$id).Macros).length === baseline; }, 8000, "the test macro's removal");
                var after = await B.fresh();
                if (list(after.get(pad.$id, "Macros")).length !== baseline) throw new Error("a fresh connection still sees the test macro");
                out.notes.push("the test macro was removed, and a fresh connection reads " + baseline + " macros on slot " + slot);
            } catch (e) {
                out.ok = false;
                out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
            }
        }
    }
    out.records = [];
    return out;
})()
