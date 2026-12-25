// Checks the Shift Layer window's Flyout row (Views/ShiftActivatorDialog.xaml
// 366-380) through the page on a box. The row sets how long the Shift Layer
// Flyout shows a layer, on the display connected to the box. PadForge fills
// it in InitFlyoutRow and shows it while the flyout is on under Extras,
// Overlays (PadPage, LayerFlyoutIsOn), which it is unless the settings turn
// it off.
//
// The run makes slot 1 as Add a Controller's Xbox tile does when the box
// lists no slot, shows the Buttons section's list and presses Add Layer
// (PadPage.xaml 3107). In the window it opens More, reads the Flyout row's
// three choices, picks Never on the page, presses the row's reset and
// presses Cancel, which saves nothing. It then opens Base's window, as a
// Base tab's Rename does (ShiftLayer_Rename_Click), where the row stands
// under the name with Base's two choices (CollapseForBaseMode), and presses
// Cancel. With the flyout off under Extras, Overlays the window shows no
// such row, which the run checks too, and it puts that switch back as it
// was. Each write is read back on a fresh connection.
//
// At the end the run closes whatever it left open and removes the slot if
// it made it. The notes name no slot, device or layer: they give counts
// and PadForge's own words.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var WIN = "Views/ShiftActivatorDialog.xaml";
    var out = B.result(WIN);
    var slot = args.slot || 1;
    // PadForge's words for the row and its choices (Strings.resx 4170-4175).
    var FLYOUT = "Flyout";
    var CHOICES = [["Stay", "While the Layer Is On"], ["Brief", "For 2 Seconds"], ["Off", "Never"]];
    var pad = null, made = false, tabs0 = 0, startHash = location.hash, flyoutWas = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function many(n, one, more) { return n + " " + (n === 1 ? one : more); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function dash() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    // The Shift Layer Flyout's switch under Extras, Overlays.
    async function flyout(on) {
        M.set(dash(), "EnableShiftLayerFlyout", on);
        await B.waitFor(function () { return dash().EnableShiftLayerFlyout === on; }, 8000, "the flyout's switch " + (on ? "on" : "off"));
    }
    function tabsNow() { return list(now().LayerTabs).map(deref).filter(Boolean); }
    function win() { var w = deref(now().ShiftDialog); return w && typeof w === "object" && w.$id !== undefined ? M.byId(w.$id) : null; }
    function record(line, check) { out.records.push({ file: WIN, line: line, check: check }); }

    // What a fresh connection reads.
    function fDeref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    function fWin(f) { var w = fDeref(f, f.get(pad.$id, "ShiftDialog")); return w && typeof w === "object" ? w : null; }
    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }

    function q(sel) { return document.querySelector(sel); }
    function dlg() { return q(".sh-dialog"); }
    function inDlg(sel) { var d = dlg(); return d ? d.querySelector(sel) : null; }
    function nameBox() { return inDlg(".sh-name"); }
    function cancelButton() { return inDlg(".pr-dlg-foot .pr-dlg-button:not(.ember-primary)"); }
    function rowOf(words) {
        var d = dlg();
        return d ? [].filter.call(d.querySelectorAll(".setting-row"), function (r) {
            var lab = r.querySelector(".pr-dlg-label");
            return shown(r) && lab && lab.textContent === words;
        })[0] || null : null;
    }

    // The sets and calls the page sends while act runs, in order, each
    // through padforge.model, which the page's parts look up on each call
    // (pages/pad-kit.js, Source).
    async function heard(act) {
        var ownSet = M.set, ownInvoke = M.invoke, got = [];
        M.set = function (obj, prop, value) { got.push({ op: "set", id: obj && obj.$id, prop: prop, value: value }); return ownSet.apply(this, arguments); };
        M.invoke = function (obj, command, arg) { got.push({ op: "invoke", id: obj && obj.$id, command: command, arg: arg }); return ownInvoke.apply(this, arguments); };
        try { await act(); } finally { M.set = ownSet; M.invoke = ownInvoke; }
        return got;
    }
    function said(got) { return got.map(function (g) { return g.op === "set" ? "set " + g.prop : g.command; }).join(", "); }

    // A press on a button, as shift-window.js gives one: the keyboard goes
    // to the button first, and the blur a headless page does not raise is
    // raised by hand.
    async function press(node, what) {
        B.reachable(node, what);
        var had = document.activeElement, left = false;
        function seen() { left = true; }
        var other = !!had && had !== node && had !== document.body;
        if (other) had.addEventListener("blur", seen);
        node.focus();
        await B.sleep(0);
        if (other) {
            had.removeEventListener("blur", seen);
            if (!left) had.dispatchEvent(new FocusEvent("blur", { relatedTarget: node }));
        }
        B.click(node, what);
    }

    async function windowShown(what) {
        var w = await B.waitFor(win, 8000, "the pad's ShiftDialog on the page's model after " + what);
        await B.waitFor(function () {
            var t = inDlg(".pr-dlg-title");
            return shown(dlg()) && shown(nameBox()) && t && t.textContent === win().Title;
        }, 5000, "the window to show after " + what);
        return w;
    }
    async function windowClosed(what) {
        await B.waitFor(function () { return !now().ShiftDialog; }, 8000, "the pad's ShiftDialog null on the page's model after " + what);
        await B.waitFor(function () { return !dlg(); }, 3000, "the window to go after " + what);
        await boxReads("after " + what, function (f) { if (fWin(f)) return "still reads the window open"; });
    }

    // The row's choices as the box lists them, and as the page's picker
    // lists them: each option's words, in order, and the one selected.
    function boxChoices(w) {
        return list(w.FlyoutComboItems).map(deref).map(function (c) { return c ? [c.Value, c.Name] : null; });
    }
    function pageChoices(row) {
        var s = row.querySelector("select");
        return { select: s, words: [].map.call(s.options, function (o) { return o.textContent; }), at: s.selectedIndex };
    }
    function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }

    // The row as the page draws it against the box's window w, with the
    // choices expected and the one selected.
    function checkRow(w, want, selected, what) {
        var row = rowOf(FLYOUT);
        if (!shown(row)) throw new Error("the page does not show the Flyout row " + what);
        if (!same(boxChoices(w), want)) throw new Error("the box lists the choices " + text(boxChoices(w)) + " " + what);
        var p = pageChoices(row);
        if (!same(p.words, want.map(function (c) { return c[1]; }))) throw new Error("the page's picker lists " + text(p.words) + " " + what);
        var at = want.map(function (c) { return c[0]; }).indexOf(selected);
        if (w.FlyoutComboSelectedValue !== selected || p.at !== at) throw new Error("the box selects " + text(w.FlyoutComboSelectedValue) + " and the page option " + p.at + " " + what);
        var lab = row.querySelector(".pr-dlg-label");
        if (!w.FlyoutLabelToolTip || lab.title !== w.FlyoutLabelToolTip) throw new Error("the label's tooltip is not the box's FlyoutLabelToolTip " + what);
        if (p.select.getAttribute("data-tip") !== w.FlyoutComboToolTip) throw new Error("the picker's tooltip is not the box's FlyoutComboToolTip " + what);
        var reset = row.querySelector('[data-ui="SettingResetButton"]');
        if (!shown(reset) || reset.disabled) throw new Error("the row's reset is not shown enabled " + what);
        return { row: row, select: p.select, reset: reset };
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        pad = padOf(root);
        if (!pad) {
            if (slot !== 1 || list(root.Pads).length) throw new Error("slot " + slot + " is not listed");
            B.step("slot 1");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
            made = true;
        }
        tabs0 = tabsNow().length;
        if (win()) throw new Error("a Shift Layer window is open before the run");
        out.notes.push((made ? "the run made the slot" : "the slot was there") + ", with " + many(tabs0, "layer tab", "layer tabs"));
        location.hash = "#/pad/" + slot;
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[0];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Buttons section");
        var views = await B.waitFor(function () { var t = q(".pm-lead > .segment-track"); return t && shown(t.children[1]) && t; }, 8000, "Picture and List");
        B.click(views.children[1], "List");
        var add = await B.waitFor(function () { var b = q(".pm-addlayer"); return shown(b) && !b.disabled && b; }, 8000, "Add Layer with the list");

        // Add Layer: a new layer's window, with the flyout on.
        B.step("Add Layer");
        flyoutWas = (await B.waitFor(dash, 8000, "the Dashboard")).EnableShiftLayerFlyout;
        if (flyoutWas !== true) await flyout(true);
        var g0 = await heard(function () { return press(add, "Add Layer"); });
        if (said(g0) !== "AddShiftLayer_Click") throw new Error("Add Layer sent " + said(g0));
        var w0 = await windowShown("Add Layer");
        if (w0.FlyoutRowVisible !== true) throw new Error("the box reads FlyoutRowVisible " + text(w0.FlyoutRowVisible) + " in a new layer's window");
        if (list(w0.MorePanelRows).indexOf("FlyoutRow") < 0) throw new Error("the box does not hold the Flyout row in More");
        out.notes.push("Add Layer opened a new layer's window with FlyoutRowVisible true and the row in More, More open " + text(w0.ShiftMoreIsExpanded));

        // More (208), which holds the row in a shift layer's window.
        B.step("More");
        if (win().ShiftMoreIsExpanded !== true) {
            var g1 = await heard(function () { return press(inDlg(".pr-dlg-more-toggle"), "More"); });
            if (said(g1) !== "set ShiftMoreIsExpanded" || g1[0].value !== true) throw new Error("More sent " + said(g1));
            await B.waitFor(function () { return win().ShiftMoreIsExpanded === true; }, 8000, "ShiftMoreIsExpanded on the page's model");
        }
        var r1 = await B.waitFor(function () { return shown(rowOf(FLYOUT)) && rowOf(FLYOUT); }, 3000, "the Flyout row under More");
        var c1 = checkRow(win(), CHOICES, "Stay", "in a new layer's window");
        if (c1.row !== r1) throw new Error("the window shows two Flyout rows");

        // Never, picked on the page.
        B.step("Never");
        var g2 = await heard(function () { return B.comboPick(c1.select, function (o) { return o.value === "2"; }, "the Flyout picker"); });
        var sets2 = g2.filter(function (g) { return g.op === "set"; });
        if (sets2.length !== 1 || sets2[0].prop !== "FlyoutComboSelectedValue" || sets2[0].value !== "Off") throw new Error("the pick sent " + said(g2));
        await B.waitFor(function () { return win().FlyoutComboSelectedValue === "Off"; }, 8000, "Off on the page's model");
        await boxReads("after Never", function (f) { var w = fWin(f); if (w.FlyoutComboSelectedValue !== "Off") return "reads the flyout " + text(w.FlyoutComboSelectedValue); });
        await B.waitFor(function () { return pageChoices(rowOf(FLYOUT)).at === 2; }, 3000, "the picker to show Never");

        // The row's reset (379), Tag Flyout: back to While the Layer Is On.
        B.step("reset");
        var g3 = await heard(function () { return press(c1.reset, "the Flyout row's reset"); });
        if (said(g3) !== "ResetSetting_Click" || !g3[0].arg || g3[0].arg.tag !== "Flyout") throw new Error("the reset sent " + said(g3) + " " + text(g3[0] && g3[0].arg));
        await B.waitFor(function () { return win().FlyoutComboSelectedValue === "Stay"; }, 8000, "Stay on the page's model");
        await boxReads("after the reset", function (f) { var w = fWin(f); if (w.FlyoutComboSelectedValue !== "Stay") return "reads the flyout " + text(w.FlyoutComboSelectedValue); });
        await B.waitFor(function () { return pageChoices(rowOf(FLYOUT)).at === 0; }, 3000, "the picker to show While the Layer Is On");

        // Cancel saves nothing.
        B.step("Cancel");
        var g4 = await heard(function () { return press(cancelButton(), "Cancel"); });
        if (said(g4) !== "Cancel") throw new Error("Cancel sent " + said(g4));
        await windowClosed("Cancel");
        if (tabsNow().length !== tabs0) throw new Error("Cancel left " + many(tabsNow().length, "layer tab", "layer tabs") + ", " + tabs0 + " before");
        out.notes.push("Cancel closed the window and left " + many(tabsNow().length, "layer tab", "layer tabs"));

        // Base's window: the row under the name, with Base's two choices.
        B.step("Base");
        var g5 = await heard(function () { M.invoke(now(), "ShiftLayer_Rename_Click", { mask: "Base" }); return B.sleep(0); });
        if (said(g5) !== "ShiftLayer_Rename_Click") throw new Error("Base's Rename sent " + said(g5));
        var w5 = await windowShown("Base's Rename");
        if (w5.FlyoutRowVisible !== true) throw new Error("the box reads FlyoutRowVisible " + text(w5.FlyoutRowVisible) + " in Base's window");
        if (list(w5.BodyPanelRows).indexOf("FlyoutRow") < 0) throw new Error("the box does not hold the Flyout row under Base's name");
        if (w5.ShiftMoreVisible !== false) throw new Error("the box shows More in Base's window");
        await B.waitFor(function () { return shown(rowOf(FLYOUT)); }, 3000, "the Flyout row in Base's window");
        var c5 = checkRow(win(), CHOICES.slice(1), "Brief", "in Base's window");
        if (shown(inDlg(".pr-dlg-more-toggle"))) throw new Error("the page shows More in Base's window");
        var body = c5.row.parentElement, rows5 = [].filter.call(body.children, shown);
        out.notes.push("Base's window shows the Flyout row in the body, place " + (rows5.indexOf(c5.row) + 1) + " of " + rows5.length + " shown there, with More hidden");
        var g6 = await heard(function () { return press(cancelButton(), "Cancel"); });
        if (said(g6) !== "Cancel") throw new Error("Cancel in Base's window sent " + said(g6));
        await windowClosed("Cancel in Base's window");

        // With the flyout off the row has nothing to set, and it goes.
        B.step("the flyout off");
        await flyout(false);
        M.invoke(now(), "ShiftLayer_Rename_Click", { mask: "Base" });
        var w7 = await windowShown("Base's Rename with the flyout off");
        if (w7.FlyoutRowVisible !== false) throw new Error("the box reads FlyoutRowVisible " + text(w7.FlyoutRowVisible) + " with the flyout off");
        await B.sleep(200);
        if (shown(rowOf(FLYOUT))) throw new Error("the page shows the Flyout row with the flyout off");
        await press(cancelButton(), "Cancel");
        await windowClosed("Cancel with the flyout off");
        await flyout(true);
        record(372, "with the flyout on, FlyoutRowVisible true in a new layer's window and in Base's: the page shows the Flyout row under More in the first and under the name with More hidden in Base's, the label carrying the box's FlyoutLabelToolTip. With EnableShiftLayerFlyout false the box reads FlyoutRowVisible false and the page shows no such row");
        record(375, "the picker lists \"While the Layer Is On\", \"For 2 Seconds\" and \"Never\" with the first selected for a new layer, and \"For 2 Seconds\" and \"Never\" with the first selected for Base, as the box lists them, with the box's FlyoutComboToolTip. Never picked on the page sends FlyoutComboSelectedValue Off, read on a fresh connection, and the picker shows Never");
        record(379, "the row's reset sends ResetSetting_Click with the tag Flyout: FlyoutComboSelectedValue Stay, read on a fresh connection, and the picker shows While the Layer Is On");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (pad && M.byId(pad.$id)) {
                var w9 = win();
                if (w9) {
                    M.invoke(w9, "Cancel");
                    await B.waitFor(function () { return !now().ShiftDialog; }, 8000, "the window's clean-up");
                    out.notes.push("clean-up: an open Shift Layer window was canceled");
                }
            }
            if (flyoutWas !== null && dash() && dash().EnableShiftLayerFlyout !== flyoutWas) await flyout(flyoutWas);
            if (made && pad && M.byId(pad.$id)) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot - 1 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f9 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + many(list((f9.obj(M.root().$id) || {}).Pads).length, "pad", "pads"));
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
