// Checks the pad page's shift-layer calls on a box (model/PageRoot.Layers.cs,
// ShiftDialog.cs and Confirm.cs). It records no page-check units. It adds a
// macro on slot 1 and adds a layer through PadForge's Shift Layer window,
// which the box runs: AddShiftLayer_Click opens it, and the run names the
// layer and presses Save, which asks for an input in Hold. It picks the first
// input the window lists by its id and presses Save again. Configure opens
// the window on the layer's values, and Cancel closes it. Configure and Save
// rename the layer, and Base's window opens, cancels and saves. The run puts
// the macro on the layer. The tab's Delete opens PadForge's confirm on the
// pad, the pad's ConfirmDialog, and the run cancels it. The window's Delete
// Layer opens the confirm again, and the confirm's action deletes the layer.
// The window's values print as booleans and counts. PadForge's delete
// disables and untags every pad's macros on the layer, walking the main
// window's pads (PadPage.xaml.cs 4464-4474). With walk set, the run makes
// slot 2 as Add a Controller's Xbox tile does, puts a macro of slot 2 on
// the layer too, and deletes slot 2 at the end unless keep2 is set. With
// author set, it turns on NoInherit for the first grid row while the layer
// is shown, as the row's switch does (PadPage.xaml 1639-1640), so the layer
// holds one authored row when it is deleted.
// Everything else it made is removed at the end, whatever happened before.
//
// At each step it reads each pad's MappingsViewLoaded and grid size on a
// fresh connection. A layer change flushes the grid into the settings only
// while that flag is true (InputService.cs 11371-11375), and PadForge sets
// it when it loads a slot's grid (InputService.cs 8734). The script cannot
// see the settings file: count the layer's rows in PadForge.xml after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("shift layer add and delete");
    var LAYER = "WalkTest";
    var pad1 = null, pad2 = null, mac1 = null, mac2 = null, mask = null, made2 = false, layerAdded = false, tabs0 = 0;
    function list(v) { return Array.isArray(v) ? v : []; }
    function sameObj(a, b) { return !!a && !!b && a.$id !== undefined && a.$id === b.$id; }
    function shiftWindow(what) {
        return B.waitFor(function () {
            var w = M.byId(pad1.$id).ShiftDialog;
            return w && typeof w === "object" && M.byId(w.$id);
        }, 8000, what);
    }
    function windowClosed(what) {
        return B.waitFor(function () { return !M.byId(pad1.$id).ShiftDialog; }, 8000, what);
    }
    function padAt(root, index) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === index; })[0] || null;
    }
    function confirmOpen() {
        var c = M.byId(pad1.$id).ConfirmDialog;
        return c && typeof c === "object" ? M.byId(c.$id !== undefined ? c.$id : c.$ref) || c : null;
    }
    function noteFlags(f, when) {
        var parts = [pad1, pad2].filter(Boolean).map(function (p) {
            var o = f.obj(p.$id);
            if (!o) return "slot " + (p.PadIndex + 1) + " gone";
            var v = o.MappingsViewLoaded;
            return "slot " + (p.PadIndex + 1) + " MappingsViewLoaded "
                + (v === undefined ? "not in the graph" : v) + ", grid " + list(o.Mappings).length;
        });
        out.notes.push(when + ": " + parts.join("; "));
    }
    async function newMacro(pad, name) {
        var p = M.byId(pad.$id);
        var known = new Set(list(p.Macros).map(function (m) { return m.$id; }));
        var n = list(p.Macros).length;
        M.invoke(p, "AddMacroCommand");
        var mac = await B.waitFor(function () {
            var q = M.byId(pad.$id), s = q && q.SelectedMacro;
            return list(q.Macros).length === n + 1 && s && typeof s === "object" && !known.has(s.$id) && s;
        }, 8000, "the new macro on slot " + (pad.PadIndex + 1));
        M.set(mac, "Name", name);
        await B.waitFor(function () { return M.byId(mac.$id).Name === name; }, 5000, "the macro's name");
        return mac;
    }
    async function removeMacro(pad, mac) {
        var p = M.byId(pad.$id);
        if (!p || !M.byId(mac.$id)) return;
        if (!sameObj(p.SelectedMacro, mac)) {
            M.set(p, "SelectedMacro", mac);
            await B.waitFor(function () { return sameObj(M.byId(pad.$id).SelectedMacro, mac); }, 5000, "the macro to be picked");
        }
        var n = list(M.byId(pad.$id).Macros).length;
        M.invoke(M.byId(pad.$id), "RemoveMacroCommand");
        await B.waitFor(function () { return list(M.byId(pad.$id).Macros).length === n - 1; }, 8000, "the macro's removal");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 200000);
        var root = await B.waitFor(function () { var r = M.root(); return padAt(r, 0) && r; }, 20000, "the graph with slot 1");
        pad1 = padAt(root, 0);
        if (padAt(root, 1)) throw new Error("slot 2 is already listed");
        if (list(pad1.Macros).length !== 0) throw new Error("slot 1 holds macros");
        tabs0 = list(pad1.LayerTabs).length;
        out.notes.push("slot 1 starts at layer " + pad1.ActiveLayerMask + " with " + tabs0 + " layer tabs");
        noteFlags(await B.fresh(), "at the start");

        if (args.walk) {
            B.step("slot 2");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad2 = await B.waitFor(function () { return padAt(M.root(), 1); }, 10000, "slot 2 on the graph");
            made2 = true;
            out.notes.push("CreateController made slot 2");
            await B.sleep(1000);
            noteFlags(await B.fresh(), "after slot 2 was made");
        }
        mac1 = await newMacro(pad1, "page-check layer walk 1");
        if (pad2) mac2 = await newMacro(pad2, "page-check layer walk 2");

        B.step("the layer");
        M.invoke(M.byId(pad1.$id), "AddShiftLayer_Click");
        var w = await shiftWindow("the Shift Layer window");
        out.notes.push("+ Shift Layer opens the window: a suggested name " + !!w.LayerNameBoxText + ", mode " + w.ModeComboSelectedValue
            + ", kind " + w.KindComboSelectedValue + ", Delete Layer shown " + w.DeleteLayerButtonVisible + ", "
            + list(w.InputComboGroups).length + " input groups, body rows " + list(w.BodyPanelRows).length);
        M.set(w, "LayerNameBoxText", LAYER);
        await B.waitFor(function () { return M.byId(w.$id).LayerNameBoxText === LAYER; }, 5000, "the window's name");
        M.invoke(M.byId(w.$id), "SaveButton_Click");
        await B.waitFor(function () { var x = M.byId(w.$id); return x && x.HintTextVisible === true; }, 5000, "Save's hint for a missing input");
        out.notes.push("Save in Hold with no input keeps the window open with its hint: " + !!M.byId(pad1.$id).ShiftDialog);
        var pick = null;
        list(M.byId(w.$id).InputComboGroups).some(function (g) {
            var items = list((g && g.$id !== undefined && M.byId(g.$id) || g || {}).Items);
            if (items.length) { pick = items[0]; return true; }
            return false;
        });
        if (!pick) throw new Error("the input picker lists no input");
        M.set(M.byId(w.$id), "InputComboSelectedItem", pick);
        await B.waitFor(function () {
            var x = M.byId(w.$id);
            return x.InputPlaceholderVisible === false && sameObj(x.InputComboSelectedItem, pick);
        }, 5000, "the picked input");
        M.invoke(M.byId(w.$id), "SaveButton_Click");
        await windowClosed("Save to close the window");
        await B.waitFor(function () {
            var p = M.byId(pad1.$id);
            return p.ActiveLayerMask && p.ActiveLayerMask !== "Base" && list(p.LayerTabs).length === tabs0 + 1;
        }, 8000, "the new layer");
        layerAdded = true;
        mask = M.byId(pad1.$id).ActiveLayerMask;
        var f1 = await B.fresh();
        out.notes.push("the window's Save in Hold with the input: slot 1 at layer " + mask + " with "
            + list(M.byId(pad1.$id).LayerTabs).length + " layer tabs, and a fresh connection reads "
            + f1.get(pad1.$id, "ActiveLayerMask") + " with " + list(f1.get(pad1.$id, "LayerTabs")).length);
        noteFlags(f1, "after the layer was added");
        B.step("configure");
        M.invoke(M.byId(pad1.$id), "ShiftLayer_Configure_Click", { mask: mask });
        var cw = await shiftWindow("the window for the layer");
        out.notes.push("Configure opens the window: the layer's name " + (cw.LayerNameBoxText === LAYER) + ", mode " + cw.ModeComboSelectedValue
            + ", Delete Layer shown " + cw.DeleteLayerButtonVisible);
        out.notes.push("Configure's window shows the layer's input: " + (cw.InputPlaceholderVisible === false));
        if (cw.LayerNameBoxText !== LAYER || cw.ModeComboSelectedValue !== "Hold" || cw.DeleteLayerButtonVisible !== true
            || cw.InputPlaceholderVisible !== false)
            throw new Error("Configure's window does not show the layer");
        M.invoke(cw, "Cancel");
        await windowClosed("Cancel to close the window");
        if (list(M.byId(pad1.$id).LayerTabs).length !== tabs0 + 1) throw new Error("Cancel changed the layer tabs");

        B.step("rename");
        M.invoke(M.byId(pad1.$id), "ShiftLayer_Configure_Click", { mask: mask });
        var rw = await shiftWindow("the window for the rename");
        M.set(rw, "LayerNameBoxText", LAYER + "2");
        await B.waitFor(function () { return M.byId(rw.$id).LayerNameBoxText === LAYER + "2"; }, 5000, "the new name");
        M.invoke(M.byId(rw.$id), "SaveButton_Click");
        await windowClosed("Save to close the renamed window");
        // PadForge renames the layer's mask with its name and moves the slot
        // to the new mask (PadPage.xaml.cs 3472-3536 at bb59658c8).
        var oldMask = mask;
        mask = await B.waitFor(function () {
            var p = M.byId(pad1.$id);
            return p.ActiveLayerMask && p.ActiveLayerMask !== oldMask && p.ActiveLayerMask;
        }, 8000, "the slot at the renamed layer's mask");
        var fr = await B.fresh();
        var tabsText = JSON.stringify(list(fr.get(pad1.$id, "LayerTabs")).map(function (t) { return (t && fr.obj(t.$id)) || t; }));
        out.notes.push("after the rename a fresh connection's tabs carry the new name: " + (tabsText.indexOf(LAYER + "2") >= 0)
            + ", and the slot is at the layer's new mask: " + (fr.get(pad1.$id, "ActiveLayerMask") === mask && mask !== oldMask));
        if (tabsText.indexOf(LAYER + "2") < 0) throw new Error("the rename did not reach the tabs");

        B.step("base");
        M.invoke(M.byId(pad1.$id), "ShiftLayer_Configure_Click", { mask: "Base" });
        var bw = await shiftWindow("Base's window");
        out.notes.push("Base's window: inputs hidden " + (bw.InputRowVisible === false) + ", More hidden " + (bw.ShiftMoreVisible === false)
            + ", the flyout row in the body " + (list(bw.BodyPanelRows).indexOf("FlyoutRow") >= 0));
        M.invoke(bw, "Cancel");
        await windowClosed("Cancel to close Base's window");
        M.invoke(M.byId(pad1.$id), "ShiftLayer_Configure_Click", { mask: "Base" });
        var bw2 = await shiftWindow("Base's window again");
        M.invoke(bw2, "SaveButton_Click");
        await windowClosed("Save to close Base's window");
        out.notes.push("Base's Save closed the window, and slot 1 stays at layer " + M.byId(pad1.$id).ActiveLayerMask);
        var first = list(M.byId(pad1.$id).Mappings)[0], firstNow = first ? (f1.obj(first.$id) || {}) : {};
        out.notes.push("with layer " + mask + " shown, the first grid row, " + firstNow.TargetSettingName
            + ", reads NoInherit " + firstNow.NoInherit);
        var item = null;
        if (args.author) {
            B.step("the authored row");
            item = list(M.byId(pad1.$id).Mappings)[0];
            if (!item) throw new Error("slot 1's grid is empty");
            M.set(M.byId(item.$id), "NoInherit", true);
            await B.waitFor(function () { return M.byId(item.$id).NoInherit === true; }, 5000, "NoInherit on the first grid row");
            await B.sleep(1500);
            var fa = await B.fresh(), ia = fa.obj(item.$id) || {};
            out.notes.push("NoInherit set on " + ia.TargetSettingName + " with layer " + fa.get(pad1.$id, "ActiveLayerMask")
                + " shown, and a fresh connection reads " + ia.NoInherit);
        }

        var macs = [mac1, mac2].filter(Boolean);
        macs.forEach(function (m) { M.set(M.byId(m.$id), "LayerMask", mask); });
        await B.waitFor(function () { return macs.every(function (m) { return M.byId(m.$id).LayerMask === mask; }); }, 5000, "the macros' layer");
        if (!macs.every(function (m) { return M.byId(m.$id).IsEnabled === true; })) throw new Error("a test macro is not enabled");
        noteFlags(await B.fresh(), "just before the delete");

        B.step("the confirm");
        M.invoke(M.byId(pad1.$id), "ShiftLayer_Delete_Click", { mask: mask });
        var c1 = await B.waitFor(confirmOpen, 8000, "the tab's Delete to open the confirm");
        out.notes.push("the tab's Delete opens the confirm: " + c1.Title + ", naming the layer " + (String(c1.Subtitle).indexOf(LAYER) >= 0)
            + ", its action " + c1.ActionButtonContent + " in " + c1.ActionButtonStyle + ", and " + c1.CancelButtonContent);
        M.invoke(c1, "Cancel");
        await B.waitFor(function () { return M.byId(pad1.$id).ConfirmDialog === null; }, 5000, "Cancel to close the confirm");
        await B.sleep(800);
        if (list(M.byId(pad1.$id).LayerTabs).length !== tabs0 + 1) throw new Error("the confirm's Cancel changed the layer tabs");
        out.notes.push("Cancel closed the confirm and kept the layer");

        B.step("the delete");
        M.invoke(M.byId(pad1.$id), "ShiftLayer_Configure_Click", { mask: mask });
        var dw = await shiftWindow("the window for the delete");
        M.invoke(dw, "DeleteLayerButton_Click");
        await windowClosed("Delete Layer to close the window");
        var c2 = await B.waitFor(confirmOpen, 8000, "Delete Layer to open the confirm");
        out.notes.push("Delete Layer closed the window and opened the confirm, and the layer tabs still number "
            + list(M.byId(pad1.$id).LayerTabs).length);
        M.invoke(c2, "ActionButton_Click");
        await B.waitFor(function () {
            var p = M.byId(pad1.$id);
            return p.ActiveLayerMask === "Base" && list(p.LayerTabs).length === tabs0 && p.ConfirmDialog === null;
        }, 8000, "the layer's delete");
        layerAdded = false;
        await B.waitFor(function () {
            return macs.every(function (m) { var x = M.byId(m.$id); return x.IsEnabled === false && x.LayerMask === ""; });
        }, 5000, "the macros disabled and untagged");
        var f2 = await B.fresh();
        var bad = [];
        macs.forEach(function (m, i) {
            var x = f2.obj(m.$id);
            out.notes.push("after the delete, slot " + (i + 1) + "'s macro reads IsEnabled " + x.IsEnabled
                + " and LayerMask " + JSON.stringify(x.LayerMask) + " on a fresh connection");
            if (x.IsEnabled !== false || x.LayerMask !== "") bad.push("slot " + (i + 1) + "'s macro");
        });
        out.notes.push("slot 1 reads layer " + f2.get(pad1.$id, "ActiveLayerMask") + " with "
            + list(f2.get(pad1.$id, "LayerTabs")).length + " layer tabs on a fresh connection");
        noteFlags(f2, "after the delete");
        if (item) out.notes.push("after the delete the first grid row reads NoInherit " + (f2.obj(item.$id) || {}).NoInherit);
        if (bad.length) throw new Error("not disabled and untagged: " + bad.join(", "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            var open = pad1 && M.byId(pad1.$id) && M.byId(pad1.$id).ShiftDialog;
            if (open && typeof open === "object") {
                M.invoke(M.byId(open.$id), "Cancel");
                await windowClosed("the window's clean-up");
            }
            var left = pad1 && M.byId(pad1.$id) && confirmOpen();
            if (left) {
                M.invoke(left, "Cancel");
                await B.waitFor(function () { return M.byId(pad1.$id).ConfirmDialog === null; }, 5000, "the confirm's clean-up");
            }
            if (layerAdded && pad1) {
                var shown = M.byId(pad1.$id).ActiveLayerMask;
                if (shown && shown !== "Base") mask = shown;
            }
            if (layerAdded && mask && pad1) {
                try {
                    M.invoke(M.byId(pad1.$id), "ShiftLayer_Delete_Click", { mask: mask });
                    var c3 = await B.waitFor(confirmOpen, 8000, "the confirm for the layer's clean-up");
                    M.invoke(c3, "ActionButton_Click");
                    await B.waitFor(function () { return M.byId(pad1.$id).ActiveLayerMask === "Base"; }, 8000, "the layer's clean-up");
                } catch (e) {
                    out.ok = false;
                    out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
                }
            }
            if (mac1 && pad1) await removeMacro(pad1, mac1);
            if (mac2 && pad2 && M.byId(pad2.$id)) await removeMacro(pad2, mac2);
            if (made2 && args.keep2) out.notes.push("slot 2 is kept (keep2)");
            else if (made2) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 1 });
                await B.waitFor(function () { return !padAt(M.root(), 1); }, 10000, "slot 2's delete");
            }
            var f3 = await B.fresh();
            var pads = list((f3.obj(M.root().$id) || {}).Pads);
            out.notes.push("clean-up: a fresh connection lists " + pads.length + " pads, and slot 1 holds "
                + list(f3.get(pad1.$id, "Macros")).length + " macros at layer " + f3.get(pad1.$id, "ActiveLayerMask"));
            noteFlags(f3, "after the clean-up");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    out.records = [];
    return out;
})()
