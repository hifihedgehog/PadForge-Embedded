// Clicks the Source picker's mouse entries (pages/pad-mappings.js,
// sourceItemView, PadPage.xaml 761-809) on a box with the uinput mouse
// fixture running with sweep (tools/linux-probe/uinput-mouse.c). The run
// makes an Xbox controller holding the mouse, as Add a Controller's tiles
// make one (MainWindow.xaml.cs 6264-6281), shows its Buttons as the list,
// opens the first row and its Source picker. What it checks:
// - The mouse's families in the open list show what each does under the
//   name, as the box words it, and a Preview, and the closed box shows a
//   name alone.
// - Preview keeps the list open and the pick as it was, and sends
//   MousePreview_Click once with the entry and the row. The box pins the
//   entry, read on a fresh connection, and the gauge stands in the
//   Preview's place with the box's words, the arc the value gives and the
//   words that it previews. The value goes to both sides with the mouse.
// - Escape closes the list, which sends SourcePicker_DropDownClosed, and
//   the box lets the preview go.
// - The box sends the inputs anew within seconds of making the controller,
//   often while the list is open. The open list is made again then, and
//   Preview sends the entry the list holds at the press.
// - The Record of the mouse gestures, in Sticks & Triggers, is marked, so that a
//   key that is recorded clicks nothing (web/shell/recording.js).
// The run deletes the controller at the end, whatever happened before.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], padId = null;
    // PadForge's words (Strings.resx at bb59658c8, line by key), and the box's
    // own for the two that name the mouse, which is the one plugged into it
    // (model/PlatformWords.cs, Mapping_Preview_Tooltip and _Moving).
    var W = {
        list: "List", // 396
        preview: "Preview", // 3449
        previewTip: "Shows how this family follows the mouse plugged into this device. Nothing is mapped until you pick it.",
        moving: "Previewing. Move the mouse plugged into this device."
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function P() { return M.byId(padId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function fp() { var r = M.root(); return r ? r.MouseFamilyPreview : null; }
    function popup() { return document.querySelector(".ui-combo-popup:not(.closing)"); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 200000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices) && r.MouseFamilyPreview;
        }, 20000, "the graph's controllers, devices and the mouse preview");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var mice = list(M.root().Devices.Devices).filter(function (d) { return d && d.IsOnline === true && d.ProductName === "PadForge Test Mouse"; });
        if (mice.length !== 1) throw new Error(mice.length + " connected rows carry the mouse fixture's name, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(mice[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && Array.isArray(p.Mappings) && p.Mappings.length && p; }, 15000, "the controller's rows");
        padId = pad.$id;
        await B.focusPage(true);
        location.hash = "#/pad/" + (pi + 1);

        // -- The list and a row's Source picker --
        B.step("the row's Source picker");
        var listTab = await B.waitFor(function () {
            return all(document, ".pv-section button, .pv-section [role=radio]").filter(function (b) { return b.textContent === W.list && shown(b); })[0];
        }, 15000, "the List segment");
        B.click(listTab, "List");
        var chevron = await B.waitFor(function () { var c = document.querySelector(".pm-row .pm-chevron"); return shown(c) && c; }, 10000, "the first row's chevron");
        B.click(chevron, "the first row's chevron");
        var select = await B.waitFor(function () { var x = document.querySelector('select.pm-inputpicker[data-ek="input"]'); return x && x.boxCombo && x; }, 10000, "the Source picker");
        var box = select.nextSibling;
        var before = select.value;
        // By the real mouse, whose press gives the box the keyboard. A bare
        // click() opens the list and moves no focus.
        await realClick(box, "the Source picker");
        await B.listAtRest("the Source picker");
        function held() { return Array.prototype.map.call(select.options, function (o) { return o.value; }).join(); }
        var last = held(), restFrom = Date.now(), anew = 0;
        await B.waitFor(function () {
            var now = held();
            if (now !== last) { last = now; restFrom = Date.now(); anew++; }
            return Date.now() - restFrom >= 1500;
        }, 15000, "the inputs to rest");
        out.notes.push("the box sent the inputs anew " + anew + " times while the list was open");
        var pop = await B.listAtRest("the Source picker");
        var described = all(pop, ".ui-combo-item").filter(function (it) { return it.querySelector(".pm-src-description"); });
        if (!described.length) throw new Error("no entry of the open list shows a line under its name");
        var bad = described.filter(function (it) {
            var o = select.options[+it.dataset.index], c = o ? M.byId(+o.value) : null;
            return !c || one(it, ".pm-src-description", "the line").textContent !== c.Description;
        });
        if (bad.length) throw new Error(bad.length + " entries show words other than the box's Description");
        var withPreview = all(pop, ".ui-combo-item").filter(function (it) { var b = it.querySelector(".pm-src-preview"); return b && !b.hidden; });
        if (!withPreview.length) throw new Error("no entry shows a Preview");
        var pb = one(withPreview[0], ".pm-src-preview", "the Preview");
        if (pb.textContent !== W.preview || pb.title !== W.previewTip) throw new Error("the Preview reads " + JSON.stringify([pb.textContent, pb.title]));
        if (box.querySelector(".pm-src-description, .pm-src-preview")) throw new Error("the closed box shows more than a name");
        out.notes.push(described.length + " entries show a line under the name, " + withPreview.length + " a Preview");

        // -- Preview --
        B.step("Preview");
        var item = withPreview[0], choice = M.byId(+select.options[+item.dataset.index].value);
        var heard = B.asks(["MousePreview_Click"]);
        if (document.activeElement !== box) throw new Error("the open list's box does not hold the keyboard before the press");
        await realClick(pb, "the Preview");
        await B.waitFor(function () { return heard.got.length === 1; }, 4000, "Preview's call");
        heard.stop();
        var arg = heard.got[0].arg;
        if (!arg || arg.$ref !== choice.$id || !arg.line || typeof arg.line.$ref !== "number")
            throw new Error("Preview sent another entry or no line: " + JSON.stringify(arg) + " for the entry " + choice.$id);
        if (!popup() || select.value !== before) throw new Error("Preview closed the list or moved the pick");
        await B.waitFor(function () { var f = fp(); return f && f.Pinned && f.Pinned.$id === choice.$id; }, 6000, "the entry pinned");
        var fr = await B.fresh(), pinnedRef = fr.get(M.root().MouseFamilyPreview.$id, "Pinned");
        if (!pinnedRef || pinnedRef.$ref !== choice.$id) throw new Error("a fresh connection reads no pin on the entry");
        var gauge = one(item, ".pm-src-gauge", "the gauge");
        await B.waitFor(function () { return !gauge.hidden && shown(gauge) && pb.hidden; }, 4000, "the gauge in the Preview's place");
        var words = all(gauge, ".pm-src-gauge-words");
        if (words[0].textContent !== W.moving) throw new Error("the gauge's first line reads " + JSON.stringify(words[0].textContent));
        await B.waitFor(function () { return words[1].textContent !== "" && words[1].textContent === fp().Caption; }, 4000, "the box's words under the arc");
        var values = [];
        for (var k = 0; k < 12; k++) { values.push(fp().Value); await B.sleep(250); }
        // Read again while the value stands between two answers of the box.
        await B.waitFor(function () {
            return (Math.abs(fp().Value) >= 0.005) === (one(gauge, ".pm-src-gauge-arc", "the arc").getAttribute("d") !== "");
        }, 2000, "the arc to follow the value");
        if (args.sweeps !== false && !(Math.max.apply(null, values) > 0.01 && Math.min.apply(null, values) < -0.01))
            throw new Error("the gauge does not follow the mouse both ways: " + values.join(","));
        out.notes.push("the box pinned the entry and the gauge showed its words; values read over 3 s: "
            + values.map(function (x) { return Math.round(x * 1000) / 1000; }).join(","));

        // -- Escape --
        B.step("Escape");
        heard = B.asks(["SourcePicker_DropDownClosed"]);
        // The list keeps the focus on its box, where its keys go
        // (controls/controls.js, the list's mousedown and the box's keys).
        if (document.activeElement !== box)
            throw new Error("the box does not hold the keyboard after the press on Preview: " + document.activeElement.tagName + "." + document.activeElement.className);
        box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        await B.waitFor(function () { return !popup(); }, 4000, "the list closed");
        await B.waitFor(function () { return heard.got.length === 1; }, 4000, "the close's call");
        heard.stop();
        await B.waitFor(function () { var f = fp(); return f && !f.Pinned; }, 6000, "the preview let go");
        var fr2 = await B.fresh();
        if (fr2.get(M.root().MouseFamilyPreview.$id, "Pinned")) throw new Error("a fresh connection still reads a pin");

        // -- The mouse gestures' Record --
        B.step("the mouse gestures");
        await B.section(pi, "Sticks & Triggers");
        var record = await B.waitFor(function () { return document.querySelector("#pad-section-host .mouse-record"); }, 8000, "the mouse gestures' Record");
        if (!record.hasAttribute("data-records")) throw new Error("the mouse gestures' Record is not marked for the keys");
        out.records.push({ line: 6568, check: "the mouse gestures' Record is marked for the keys" });
        out.records.push({ line: 765, check: "a mouse family's Preview keeps the Source picker's list open and its pick, and sends "
            + "MousePreview_Click once with the entry and its line. The box pins the entry, read on a fresh connection, and the "
            + "gauge stands in the Preview's place with its line, the arc and the box's words. Escape closes the list, which "
            + "sends SourcePicker_DropDownClosed, and the box lets the preview go" });
        out.records.push({ line: 789, check: "the open Source picker shows under each mouse family's name what it does, as the "
            + "box's Description gives it, and the closed box shows a name alone" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (popup()) document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j], count = S.navItems().length;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return S.navItems().length === count - 1; }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            await B.focusPage(false);
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
