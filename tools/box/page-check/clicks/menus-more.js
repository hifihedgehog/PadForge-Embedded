// Checks the menu editor's More fold (Views/PadPage.xaml 17254-17471) on a
// box. The run makes slot 1 as Add a Controller's Xbox tile does when the
// box lists no slot (MainWindow.xaml.cs 6305-6322), adds a menu with New
// Menu, opens the fold, drives each control it shows and reads each write
// back on a fresh connection. Click's Record goes as the Records of
// clicks/menus-cells.js do: twice where the slot has a device online, and
// once, with the box's answer on the status line, where it has none
// (RecorderService.StartRecordingFreeform). Layer shows only while the slot has shift
// layers or the menu a scope, and Layer Holds the Menu Open only once a
// layer is named, so a new slot passes over both. Show on Web Controller
// shows on a Touch Grid menu (MenuEditorItem.cs 347), so the run sets the
// style to Touch Grid for it and puts the style back. At the end the run
// removes the menu, and the slot if it made it, whatever happened before.
// The notes name no slot or device: they give counts and indexes only.
//
// window.__boxClick holds the run's settings: slot (the route's slot
// number, 1 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var slot = args.slot || 1;
    var pad = null, made = false, baseline = 0, menu = null, startHash = location.hash;
    var RECORDING = "Recording" + String.fromCharCode(0x2026);
    var NO_DEVICE = "No device connected to record from."; // Strings.resx 290, Status_NoDeviceToRecord
    var answered = false;

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return JSON.stringify(v); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === slot - 1; })[0] || null;
    }
    function now() { return M.byId(pad.$id); }
    function menuIds(p) { return list(p && p.Menus).map(idOf); }
    function m() { return M.byId(menu); }
    function rowId() { return idOf(m().OpenRow); }

    function q(sel) { return document.querySelector(sel); }
    function macrosSwitch() { return q(".macros-list-card > .macros-list-head > .macros-list-switch"); }
    function newMenu() { return q(".macros-list-rule .macros-list-add"); }
    function part() { return document.querySelectorAll(".macros-editor-card > .macros-part")[1]; }
    function opens() { var p = part(); return p && p.querySelector(".menus-opens"); }
    function fold() { var p = part(); return p && p.querySelector(".more-row.macros-more"); }

    // A picker by its name for a screen reader (pages/pad-macros.js).
    function picker(root, label) { return root && root.querySelector('select[aria-label="' + label + '"]'); }
    function rowOf(node) { return node.closest(".row-option-line"); }
    function resetOf(node) { return rowOf(node).querySelector(":scope > .row-option-reset .quiet-reset"); }

    async function boxReads(what, check) {
        var f = await B.fresh();
        var bad = check(f);
        if (bad) throw new Error("a fresh connection " + bad + " " + what);
        return f;
    }
    function hostOf(f) {
        var h = f.get(menu, "SelectedHost");
        return h && h.$ref !== undefined ? f.obj(h.$ref) : h;
    }

    async function waitShown(root, label, what) {
        return B.waitFor(function () { var s = picker(root(), label); return s && shown(s.boxCombo && s.boxCombo.box) && s; }, 8000, what);
    }

    // A setting picker of the open cell or of the menu: picks the item
    // whose Value is value by its Label, then reads member on the box.
    async function pickValue(root, label, obj, listName, member, value, line) {
        var before = M.byId(obj)[member];
        var target = list(M.byId(obj)[listName]).filter(function (it) { return it && typeof it === "object" && it.Value === value; })[0];
        if (!target) throw new Error(listName + " holds no Value " + value);
        var s = await waitShown(root, label, label + " to show");
        var words = await B.comboPick(s, function (o) { return o.textContent === target.Label; }, label);
        await B.waitFor(function () { return M.byId(obj)[member] === value; }, 8000, member + " on the page's model");
        await boxReads("after " + label, function (f) { if (f.get(obj, member) !== value) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: label + " picks " + text(words) + ": " + member + " " + text(before) + " to " + text(value) + ", read on a fresh connection" });
        return before;
    }

    async function resetTo(button, obj, member, was, line, what) {
        B.click(button, what);
        await B.waitFor(function () { return M.byId(obj)[member] === was; }, 8000, member + " back on the page's model");
        await boxReads("after " + what, function (f) { if (f.get(obj, member) !== was) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: what + " puts " + member + " back to " + text(was) + ", read on a fresh connection" });
    }

    // A Record pressed twice: the box's words for it go from Record to
    // Recording... and back, read on a fresh connection each time, and the
    // button's face from Record to Stop and back.
    async function recordTwice(button, obj, member, line, what) {
        var was = M.byId(obj)[member];
        if (!shown(button)) throw new Error(what + "'s Record does not show");
        B.click(button, what + "'s Record");
        await B.waitFor(function () { return M.byId(obj)[member] === RECORDING; }, 8000, member + " " + RECORDING + " on the page's model");
        await B.waitFor(function () { return button.classList.contains("stop") && button.textContent === "Stop"; }, 3000, what + "'s Record to show Stop");
        await boxReads("after " + what + "'s Record", function (f) { if (f.get(obj, member) !== RECORDING) return "reads " + member + " " + text(f.get(obj, member)); });
        B.click(button, what + "'s Stop");
        await B.waitFor(function () { return M.byId(obj)[member] === was; }, 8000, member + " back on the page's model");
        await B.waitFor(function () { return !button.classList.contains("stop") && button.textContent === "Record"; }, 3000, what + "'s Record to show Record");
        await boxReads("after " + what + "'s Stop", function (f) { if (f.get(obj, member) !== was) return "reads " + member + " " + text(f.get(obj, member)); });
        out.records.push({ line: line, check: what + "'s Record starts the recording and a second press stops it: " + member + " " + text(was) + " to " + text(RECORDING) +
            " and back, the face Record to Stop and back, read on a fresh connection. No input was pressed, so no capture ran" });
    }
    function recordOf(select) { return rowOf(select).querySelector(".macro-actions-record"); }

    function deviceOnline() {
        return list(now().MappedDevices).some(function (d) {
            var x = d && d.$ref !== undefined ? M.byId(d.$ref) : d;
            return !!x && x.IsOnline === true;
        });
    }
    function status() { var r = M.root(); return r && r.Main ? r.Main.StatusText : undefined; }

    // A Record on a slot with no device online: one press. The page sends
    // command with arg, the button stays Record and member stays as it
    // was, read on a fresh connection. The first such press whose status
    // line changes to the no-device words is the box's answer and is
    // recorded. Any other is listed as passed over.
    async function recordUnit(button, obj, member, command, arg, line, what) {
        if (deviceOnline()) return recordTwice(button, obj, member, line, what);
        var was = M.byId(obj)[member], before = status();
        if (!answered && !out.notes.some(function (n) { return n.indexOf("the status line") === 0; }))
            out.notes.push("the status line " + (before === NO_DEVICE ? "already read" : "did not read") + " the no-device words before the first Record");
        if (!shown(button)) throw new Error(what + "'s Record does not show");
        var heard = B.asks([command]);
        B.click(button, what + "'s Record");
        var seen = false;
        if (!answered && before !== NO_DEVICE) {
            seen = !!await B.waitFor(function () { return status() === NO_DEVICE; }, 8000, "the box's no-device words on the status line");
        } else {
            await B.sleep(800);
        }
        var got = heard.stop();
        var argWas = got.length ? got[0].arg : null;
        var argOk = arg === undefined ? argWas === undefined : (typeof arg === "string" ? argWas === arg : idOf(argWas) === arg);
        if (got.length !== 1 || got[0].id !== pad.$id || !argOk) throw new Error(what + "'s Record sent " + got.length + " " + command + " calls, not one on the pad with its argument");
        if (M.byId(obj)[member] !== was || button.classList.contains("stop") || button.textContent !== "Record") throw new Error(what + "'s Record armed with no device online");
        await boxReads("after " + what + "'s Record", function (f) { if (f.get(obj, member) !== was) return "reads " + member + " " + text(f.get(obj, member)); });
        var sent = command + (arg === undefined ? " with no argument" : typeof arg === "string" ? " with " + text(arg) : " with the opener's row");
        if (seen) {
            answered = true;
            out.records.push({ line: line, check: what + "'s Record sends " + sent + ". The slot has no device online, so the box arms nothing and its status line reads " +
                text(NO_DEVICE) + ". " + member + " stays " + text(was) + " and the face stays Record, read on a fresh connection" });
        } else {
            out.skipped.push({ line: line, why: what + "'s Record sent " + sent + ", but with no device online the box's answer repeats the status line an earlier press set, so it cannot be told apart" });
        }
    }

    // The pad page's header, with its device bar, stands over the
    // section's own scroll area (pages/pad.css), so a control scrolled up
    // out of that area still lies inside the window, under the header.
    // The kit scrolls a control only when it lies outside the window, so a
    // control the run comes back to above the fold is brought to the
    // window's middle first.
    async function middle(node) {
        node.scrollIntoView({ block: "center", inline: "nearest" });
        await B.sleep(50);
        return node;
    }

    // A switch of the fold's: a click flips member, read on a fresh
    // connection, then its reset puts it back.
    async function switchUnit(words, member, line, resetLine) {
        var input = await B.waitFor(function () {
            var f = fold(), i = f && f.querySelector('.switch-check-box input[aria-label="' + words + '"]');
            return i && shown(i.parentNode) && i;
        }, 8000, words + " to show");
        var was = m()[member];
        B.click(input, words);
        await B.waitFor(function () { return m()[member] === !was; }, 8000, member + " on the page's model");
        await boxReads("after " + words, function (f) { if (f.get(menu, member) !== !was) return "reads " + member + " " + text(f.get(menu, member)); });
        out.records.push({ line: line, check: words + " " + text(was) + " to " + text(!was) + ", read on a fresh connection" });
        await resetTo(resetOf(input), menu, member, was, resetLine, words + "'s reset");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        pad = padOf(root);
        if (!pad) {
            if (slot !== 1 || list(root.Pads).length) throw new Error("slot " + slot + " is not listed");
            B.step("slot 1");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
            made = true;
        }
        location.hash = "#/pad/" + slot;
        baseline = list(now().Menus).length;
        out.notes.push((made ? "the run made the slot" : "the slot was there") + ", with " + baseline + " menus");

        B.step("a menu");
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[5];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Macros & Menus section");
        B.click(await B.waitFor(function () { var p = macrosSwitch(); return shown(p) && p; }, 5000, "the macros' part switch"), "the macros' part switch");
        await B.waitFor(function () { return now().SelectedConfigTab === 1; }, 8000, "SelectedConfigTab 1");
        var before = menuIds(now());
        B.click(await B.waitFor(function () { var b = newMenu(); return shown(b) && b; }, 5000, "New Menu"), "New Menu");
        menu = await B.waitFor(function () {
            var s = now().SelectedMenu;
            return s && before.indexOf(idOf(s)) < 0 && menuIds(now()).indexOf(idOf(s)) >= 0 && idOf(s);
        }, 8000, "the new menu");

        // The fold (17162): its hint names the rows its rules show, and a
        // click on its head opens it. Whether it is open is the page's own
        // (StateKey), so the box reads nothing of it.
        B.step("the fold");
        var more = await B.waitFor(function () { var f = fold(); return f && shown(f) && f; }, 8000, "the More fold");
        var head = more.querySelector("[aria-expanded]");
        out.notes.push("the fold's hint reads " + text(more.querySelector(".fold-hint").textContent));
        if (head.getAttribute("aria-expanded") !== "true") B.click(head, "the More fold's head");
        await B.waitFor(function () { return head.getAttribute("aria-expanded") === "true"; }, 3000, "the fold to open");

        // Layer and Layer Holds the Menu Open (17195-17236).
        var layerShows = now().HasShiftLayers === true || m().ShowsLayerRow === true;
        if (!layerShows) {
            out.skipped.push({ line: 17215, why: "the slot has no shift layers and the menu no scope, so the row does not show (17196-17208)" });
            out.skipped.push({ line: 17223, why: "the slot has no shift layers and the menu no scope, so the row does not show (17196-17208)" });
        } else {
            out.skipped.push({ line: 17215, why: "the run does not pick a layer, which would leave the menu scoped to it" });
        }
        if (m().ShowLayerHold !== true) {
            out.skipped.push({ line: 17233, why: "no layer is named, so ShowLayerHold is false and the row does not show" });
            out.skipped.push({ line: 17235, why: "no layer is named, so ShowLayerHold is false and the row does not show" });
        }

        // Click Input (17257), its Record (17265) and its reset (17274).
        B.step("Click Input");
        var clickWas = m().ClickSelected;
        var choices = list(m().ClickChoicesView).filter(function (it) { return it && typeof it === "object" && typeof it.Descriptor === "string"; });
        var choice = choices.filter(function (it) { return it.Descriptor && it.Descriptor !== clickWas; })[0];
        if (!choice) throw new Error("ClickChoicesView holds no input the run can pick");
        var clickSel = await waitShown(fold, "Click Input", "Click Input to show");
        await B.comboPick(clickSel, function (o) { return choices[Number(o.value)] === choice; }, "Click Input");
        await B.waitFor(function () { return m().ClickSelected === choice.Descriptor; }, 8000, "ClickSelected on the page's model");
        await boxReads("after Click Input", function (f) { if (f.get(menu, "ClickSelected") !== choice.Descriptor) return "reads ClickSelected " + text(f.get(menu, "ClickSelected")); });
        out.records.push({ line: 17257, check: "Click Input picks item " + choices.indexOf(choice) + " of " + choices.length + " in ClickChoicesView: ClickSelected " + text(clickWas) + " to its Descriptor, read on a fresh connection" });
        var clickReset = rowOf(clickSel).querySelector(".row-option-reset button");
        B.click(clickReset, "Click Input's reset");
        await B.waitFor(function () { return m().ClickSelected === clickWas; }, 8000, "ClickSelected back on the page's model");
        await boxReads("after Click Input's reset", function (f) { if (f.get(menu, "ClickSelected") !== clickWas) return "reads ClickSelected " + text(f.get(menu, "ClickSelected")); });
        out.records.push({ line: 17274, check: "Click Input's reset runs ResetClickCommand and puts ClickSelected back to " + text(clickWas) + ", read on a fresh connection" });
        out.notes.push(deviceOnline() ? "the slot has a device online" : "the slot has no device online");
        await recordUnit(recordOf(clickSel), menu, "ClickRecordText", "MenuRecordTargetCommand", "Click", 17265, "Click Input");

        // Fire Mode (17279) and its reset (17291), with the caption of the
        // mode picked (17297). The caption is a TextBlock with no name, which
        // the gaps report counts as no unit of its own, so its check joins
        // Fire Mode's record.
        B.step("Fire Mode");
        var fireWas = m().FireTypeIndex;
        var fires = list(m().FireOptions).map(function (it) { return it && it.$ref !== undefined ? M.byId(it.$ref) : it; });
        var other = fires.filter(function (it) { return it && it.Value !== fireWas; })[0];
        await pickValue(fold, "Fire Mode", menu, "FireOptions", "FireTypeIndex", other.Value, 17279);
        var caption = fold().querySelector(".menus-fire-caption");
        await B.waitFor(function () { return caption.textContent === m().SelectedFireDescription && shown(caption); }, 4000, "the caption to show the box's SelectedFireDescription");
        var f2 = await B.fresh();
        if (f2.get(menu, "SelectedFireDescription") !== caption.textContent) throw new Error("the caption differs from a fresh connection's SelectedFireDescription");
        var fireRecord = out.records.filter(function (r) { return r.line === 17279; }).pop();
        fireRecord.check += ", and the caption under it shows the SelectedFireDescription a fresh connection reads";
        await resetTo(rowOf(await waitShown(fold, "Fire Mode", "Fire Mode to show")).querySelector(".row-option-reset button"), menu, "FireTypeIndex", fireWas, 17291, "Fire Mode's reset");

        // Center Cell (17304, 17306), on a Radial Ring.
        B.step("Center Cell");
        if (m().IsRadial === true) await switchUnit("Center Cell", "HasCenter", 17304, 17306);
        else out.skipped.push({ line: 17304, why: "the new menu is not a Radial Ring" });

        // Engage Deadzone (17311, 17315, 17319).
        B.step("Engage Deadzone");
        var dzWas = m().EngageDeadzonePercent;
        var slider = await B.waitFor(function () { var f = fold(), s = f && f.querySelector('input.ui-slider[aria-label="Engage Deadzone"]'); return s && shown(s) && s; }, 8000, "the Engage Deadzone slider");
        await B.slide(slider, 40.5, "the Engage Deadzone slider");
        await B.waitFor(function () { return m().EngageDeadzonePercent === 40; }, 8000, "EngageDeadzonePercent 40 on the page's model");
        await boxReads("after the slider", function (f) { if (f.get(menu, "EngageDeadzonePercent") !== 40) return "reads EngageDeadzonePercent " + text(f.get(menu, "EngageDeadzonePercent")); });
        out.records.push({ line: 17311, check: "the slider moved to 40.5 writes EngageDeadzonePercent " + text(dzWas) + " to 40, rounded to even as the binding converts it to an int, read on a fresh connection" });
        var dzBox = rowOf(slider).querySelector('input:not(.ui-slider)[aria-label="Engage Deadzone"]');
        await B.typeThenLeave(dzBox, "33", "the Engage Deadzone box");
        await B.waitFor(function () { return m().EngageDeadzonePercent === 33; }, 8000, "EngageDeadzonePercent 33 on the page's model");
        await boxReads("after the box", function (f) { if (f.get(menu, "EngageDeadzonePercent") !== 33) return "reads EngageDeadzonePercent " + text(f.get(menu, "EngageDeadzonePercent")); });
        await B.waitFor(function () { return +slider.value === 33; }, 3000, "the slider to show 33");
        out.records.push({ line: 17315, check: "the box typed 33 writes EngageDeadzonePercent 40 to 33 when it loses the focus, read on a fresh connection, and the slider shows 33" });
        await resetTo(rowOf(slider).querySelector(".row-option-reset button"), menu, "EngageDeadzonePercent", dzWas, 17319, "Engage Deadzone's reset");

        // Show Labels (17332, 17334).
        B.step("Show Labels");
        await switchUnit("Show Labels", "ShowLabels", 17332, 17334);

        // Screen Position X and Y, Size and Opacity (17338-17370): each box
        // typed and left, read on a fresh connection, then its reset. The
        // box holds what it takes to its range (MenuEditorItem, ScalePercent).
        B.step("geometry");
        var GEO = [["PosXPercent", "Screen Position X", 17338, 17343, 30], ["PosYPercent", "Screen Position Y", 17347, 17352, 70],
            ["ScalePercent", "Size", 17356, 17361, 150], ["OpacityPercent", "Opacity", 17365, 17370, 60]];
        function geoBox(words) {
            return B.waitFor(function () {
                var f = fold(), i = f && f.querySelector('input.menus-number[aria-label="' + words + '"]');
                return i && shown(i) && i;
            }, 8000, words + " to show");
        }
        async function geoType(g, value) {
            var box = await geoBox(g[1]);
            await B.typeThenLeave(box, String(value), g[1] + "'s box");
            await B.waitFor(function () { return m()[g[0]] === value; }, 8000, g[0] + " " + value + " on the page's model");
            await B.waitFor(function () { return box.value === String(value); }, 3000, g[1] + "'s box to show " + value);
            return box;
        }
        // Their tooltips (Strings.resx 5326-5328), the label's and the box's.
        var APOS = String.fromCharCode(0x2019), POS_TIP = "Where the overlay" + APOS + "s center sits on screen, in percent. 50 and 50 is the middle.";
        var GEO_TIPS = { PosXPercent: POS_TIP, PosYPercent: POS_TIP, ScalePercent: "Overlay size, in percent of its normal size.", OpacityPercent: "Overlay opacity. 100% is fully solid." };
        var geoWas = GEO.map(function (g) { return m()[g[0]]; });
        for (var gi = 0; gi < GEO.length; gi++) {
            var g = GEO[gi], was = geoWas[gi], to = g[4] === was ? g[4] + 5 : g[4];
            var gBox = await geoType(g, to);
            await boxReads("after " + g[1], function (f) { if (f.get(menu, g[0]) !== to) return "reads " + g[0] + " " + text(f.get(menu, g[0])); });
            var gLabel = rowOf(gBox).querySelector(".row-option-label");
            if (gBox.title !== GEO_TIPS[g[0]] || !gLabel || gLabel.title !== GEO_TIPS[g[0]]) throw new Error(g[1] + "'s label and box do not carry PadForge's tooltip");
            out.records.push({ line: g[2], check: g[1] + "'s box, tipped as its label is, typed " + to + " writes " + g[0] + " " + text(was) + " to " + to + " when it loses the focus, read on a fresh connection, and the box shows it" });
            await resetTo(resetOf(gBox), menu, g[0], was, g[3], g[1] + "'s reset");
        }
        // Size typed past its top: the box takes 400 (MenuEditorItem,
        // ScalePercent), and the page's box shows what the box kept.
        var sizeBox = await geoBox("Size");
        await B.typeThenLeave(sizeBox, "999", "Size's box");
        await B.waitFor(function () { return m().ScalePercent === 400; }, 8000, "ScalePercent 400 on the page's model");
        await B.waitFor(function () { return sizeBox.value === "400"; }, 3000, "Size's box to show 400");
        var sizeRecord = out.records.filter(function (r) { return r.line === 17356; }).pop();
        sizeRecord.check += ", and 999 typed there leaves ScalePercent 400, the most the box takes, which the box shows";

        // Reset Menu Geometry (17328), at the end of Menu Overlay's head:
        // with each value moved and Show Labels off, it puts back 50, 50,
        // 100, 90 and Show Labels on (MenuEditorItem, ResetGeometry).
        B.step("Reset Menu Geometry");
        var labelsWas = m().ShowLabels;
        for (var gj = 0; gj < GEO.length; gj++) await geoType(GEO[gj], GEO[gj][4]);
        var labelsBox = fold().querySelector('.switch-check-box input[aria-label="Show Labels"]');
        if (m().ShowLabels === true) {
            B.click(labelsBox, "Show Labels");
            await B.waitFor(function () { return m().ShowLabels === false; }, 8000, "ShowLabels false on the page's model");
        }
        var head = fold().querySelector(".menus-overlay-head");
        var geoReset = head && head.querySelector(":scope > .row-option-reset .quiet-reset");
        if (!geoReset || geoReset.title !== "Reset Menu Geometry") throw new Error("Menu Overlay's head holds no reset tipped Reset Menu Geometry");
        B.click(geoReset, "Reset Menu Geometry");
        var DEF = { PosXPercent: 50, PosYPercent: 50, ScalePercent: 100, OpacityPercent: 90, ShowLabels: true };
        await B.waitFor(function () { return Object.keys(DEF).every(function (k) { return m()[k] === DEF[k]; }); }, 8000, "the geometry and Show Labels back on the page's model");
        await boxReads("after Reset Menu Geometry", function (f) {
            var bad = Object.keys(DEF).filter(function (k) { return f.get(menu, k) !== DEF[k]; });
            if (bad.length) return "reads " + bad.map(function (k) { return k + " " + text(f.get(menu, k)); }).join(", ");
        });
        out.records.push({ line: 17328, check: "Reset Menu Geometry, with the four values moved and Show Labels off, puts PosXPercent, PosYPercent, ScalePercent and OpacityPercent back to 50, 50, 100 and 90 and ShowLabels to true, read on a fresh connection" });
        for (var gk = 0; gk < GEO.length; gk++) {
            if (m()[GEO[gk][0]] !== geoWas[gk]) await geoType(GEO[gk], geoWas[gk]);
        }
        if (m().ShowLabels !== labelsWas) {
            B.click(fold().querySelector('.switch-check-box input[aria-label="Show Labels"]'), "Show Labels");
            await B.waitFor(function () { return m().ShowLabels === labelsWas; }, 8000, "ShowLabels back to " + labelsWas);
        }

        // Show on Web Controller (17243, 17245), on a Touch Grid.
        B.step("Show on Web Controller");
        var styleWas = m().KindIndex;
        var grid = list(m().KindOptions).map(function (it) { return it && it.$ref !== undefined ? M.byId(it.$ref) : it; }).filter(function (it) { return it && it.Value === 1; })[0];
        var style = await B.waitFor(function () { var s = picker(opens(), "Style"); return s && shown(s.boxCombo && s.boxCombo.box) && s; }, 8000, "Style to show");
        await middle(style.boxCombo.box);
        await B.comboPick(style, function (o) { return o.textContent === grid.Label; }, "Style");
        await B.waitFor(function () { return m().ShowWebControllerRow === true; }, 8000, "ShowWebControllerRow");
        await switchUnit("Show on Web Controller", "ShowOnWebController", 17243, 17245);
        B.click(await middle(resetOf(picker(opens(), "Style"))), "Style's reset");
        await B.waitFor(function () { return m().KindIndex === styleWas; }, 8000, "KindIndex back on the page's model");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (document.querySelector(".ui-combo-popup")) document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0 }));
            if (pad && !made && menu !== null && M.byId(pad.$id) && menuIds(now()).indexOf(menu) >= 0) {
                M.set(now(), "SelectedMenu", M.byId(menu));
                await B.waitFor(function () { return idOf(now().SelectedMenu) === menu; }, 5000, "the test menu to be picked");
                M.invoke(now(), "RemoveMenuCommand");
                await B.waitFor(function () { return menuIds(now()).indexOf(menu) < 0; }, 8000, "the test menu's removal");
                var after = await B.fresh();
                if (menuIds(after.obj(pad.$id)).length !== baseline) throw new Error("a fresh connection reads " + menuIds(after.obj(pad.$id)).length + " menus, not " + baseline);
                out.notes.push("clean-up: the test menu was removed, and a fresh connection reads " + baseline + " menus");
            }
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: slot - 1 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f3 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + list((f3.obj(M.root().$id) || {}).Pads).length + " pads");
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
