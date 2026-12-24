// Opens the left trigger's Sensitivity preset list in Sticks & Triggers
// (pages/pad-sticks.js presetCombo, PadPage.xaml 6320-6330) on a box. The
// picker is a stock ComboBox in WPF-UI's style (wpfui 4.3.0 ComboBox.xaml
// 263-314), drawn by the page's shared ComboBox (controls/controls.js,
// kinds.ComboBox), so what the run checks holds for every list of that
// kind:
// - Under its box, the list's top stands 1 under the box's bottom and its
//   left on the box's left. The Popup is Placement Bottom with
//   VerticalOffset 1 (ComboBox.xaml 263-272). Its child, the
//   EffectThicknessDecorator, takes a margin of 30,0,30,30
//   (EffectThicknessDecorator.cs 163-166 and 197-203), and WPF lines up
//   the child's own box, inside that margin, on the target's corner (wpf
//   Popup.cs 2372-2412), so the margin moves the list nowhere.
// - Over its box, where the view has no room under it, the list's bottom
//   stands 1 under the box's top. WPF moves the target's corners by the
//   offsets before it pairs them (Popup.cs 2298 and 2343), and Bottom's
//   second pair puts the target's top left on the child's bottom left
//   (2513-2514).
// - Under its box and over it alike, the list slides down 90 over 0.167 s
//   on a circle's ease out (ComboBox.xaml 337-346) inside a window that
//   ends at the list's top (273-276), so nothing shows over the top edge it
//   comes to rest at. It does not fade (PopupAnimation None, 172), and it
//   has no shadow until the slide is over (EffectThicknessDecorator.cs
//   117-126). Its chevron turns over 0.167 s at an even rate (ComboBox.xaml
//   331-336).
// - A press of the left, middle or right button outside the open list
//   closes it and reaches nothing, since the ComboBox holds the mouse and
//   handles that press (ComboBox.cs 219-220, 1651-1686 and 1688-1709).
//   After a left or middle press no click follows, and the next press
//   lands. A right press's release goes on to what is under the pointer
//   (PopupControlService.cs 190-210). The run presses with the real mouse.
// - A left press on the closed box opens the list as it goes down and
//   takes the focus to the box: the box is WPF-UI's ToggleButton with
//   ClickMode Press (wpfui 4.3.0 ComboBox.xaml 242-250, ButtonBase.cs
//   413-471), and the ComboBox takes the focus on a press (ComboBox.cs
//   1688-1709). A left release over the box leaves the list open, even
//   after the pointer has been over the items, since the toggle handles
//   every left release (ButtonBase.cs 477-497) and the ComboBox's own
//   handler takes no handled one (Generated/UIElement.cs 731). Let go over
//   an item, the press picks it and closes the list (ComboBoxItem.cs
//   108-117, ComboBox.cs 1238-1247). Let go off the list and the box after
//   the pointer has been over the items, it closes the list with nothing
//   picked (ComboBox.cs 1745-1760, 1762-1802 and 208). The release and its
//   click reach nothing in either case.
// - A left press on a text box beside the open list closes the list and
//   leaves the focus on the list's box, and the text box hears nothing of
//   the press. While a left press outside the list is held, a script's
//   click() lands and a key changes nothing, so the press's release and
//   click still reach nothing.
// - The list closes as the page's window loses the focus, as the keyboard
//   leaves the ComboBox then (HwndKeyboardInputProvider.cs 325-363 and
//   697-726, KeyboardDevice.cs 949-959, ComboBox.cs 1109-1128). A blur of
//   the box alone, with the box keeping the focus, leaves it open. The
//   run raises both blurs.
// - The list closes when a redraw takes its box off the page: here the left
//   stick's Sensitivity list (PadPage.xaml 5126-5135) is open, with the
//   section unscrolled, as the slot's type changes and the section draws
//   again whole (pad-sticks.js mount). WPF's ComboBox holds the mouse while
//   its list is open (ComboBox.cs 219-220), the mouse lets go of an element
//   that leaves its window (MouseDevice.cs 688-746 and 787-801), and the
//   ComboBox closes as it loses the mouse (ComboBox.cs 1651-1686). Its
//   close is raised once, and the new section's picker opens a list of its
//   own. It closes too when its select turns disabled and when its box
//   stops showing (MouseDevice.cs 748-760 and 833-861).
// - Each row's pick writes the preset's curve and the preset's name
//   follows it, and the row's reset puts back Linear, each read on a
//   fresh connection (PadPage.xaml.cs 6392-6403 and 6416-6425 at bb59658c8).
// The view stands in for the screen a Popup keeps to (GetScreenBounds,
// Popup.cs 2655-2695). The run makes slot 1 as Add a Controller's Xbox tile
// does when the box lists no slot (MainWindow.xaml.cs 6264-6281), with the
// page as the focused window (focusPage), changes its type to PlayStation
// (ChangeSlotType, MainWindow.xaml.cs 4886) and deletes it at the end,
// whatever happened before. Run it on a board with the settings copied first
// and put back after. The notes name no slot or device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/PadPage.xaml");
    // PadForge's word (Strings.resx 2749): Macro_Sensitivity.
    var SENSITIVITY = "Sensitivity";
    // Three of PadForge's six presets (CurveLut.cs 136-144): Linear, which
    // each reset writes (TriggerConfigItem.cs 152, StickConfigItem.cs 710),
    // Smooth and Aggressive.
    var LINEAR = "0,0;1,1", SMOOTH = "0,0;0.5,0.2;1,1", AGGRESSIVE = "0,0;0.5,0.8;1,1";
    var made = false, focused = false, undo = null, startHash = location.hash;

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function near(a, b, d) { return Math.abs(a - b) < d; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null;
    }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    // The slot's first stick or trigger on the page's model.
    function firstOf(member) {
        var p = padOf(M.root());
        return p && deref(list(p[member])[0]);
    }
    function popups() { return document.querySelectorAll(".ui-combo-popup").length; }
    function popup() { return document.querySelector(".ui-combo-popup"); }
    function center(el) {
        var r = el.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }
    function kindOf(el) {
        var c = el && el.getAttribute && el.getAttribute("class");
        return el ? el.tagName.toLowerCase() + (c ? "." + c.split(" ")[0] : "") : "nothing";
    }
    // Counts the events of the types named that reach el, at el or from
    // below it.
    function hear(el, types) {
        var n = {};
        function on(e) { n[e.type] = (n[e.type] || 0) + 1; }
        types.forEach(function (k) { el.addEventListener(k, on); });
        return {
            n: n,
            stop: function () { types.forEach(function (k) { el.removeEventListener(k, on); }); },
            tally: function () { return types.map(function (k) { return k + " " + (n[k] || 0); }).join(", "); }
        };
    }
    // A point off the open list and its box, and the element there.
    function offList(sel, what) {
        var pop = popup(), hit = document.elementFromPoint(20, 20);
        if (!hit || (pop && pop.contains(hit)) || sel.boxCombo.box.contains(hit)) throw new Error(what + ": no point off the list and its box");
        return hit;
    }

    // The left trigger's Sensitivity row, the third of its card's first
    // rows (triggerFirstRows), and its picker.
    function picker() {
        var card = document.querySelector("#pad-section-host .trigger-card");
        var rows = card ? card.querySelectorAll(".first-rows > .setting-row") : [];
        var row = rows[2];
        var sel = row && row.querySelector('select[data-ui="ComboBox"]');
        if (!sel || !sel.boxCombo) throw new Error("no Sensitivity picker on the first trigger card");
        var label = row.querySelector(".dz-label");
        if (!label || label.textContent !== SENSITIVITY) throw new Error("the third row's label reads " + JSON.stringify(label && label.textContent));
        return sel;
    }

    // The left stick's Sensitivity picker, the second of its card's first
    // rows (stickFirstRows).
    function stickPicker() {
        var card = document.querySelector("#pad-section-host .stick-card");
        var rows = card ? card.querySelectorAll(".first-rows > .setting-row") : [];
        var sel = rows[1] && rows[1].querySelector('select[data-ui="ComboBox"]');
        if (!sel || !sel.boxCombo) throw new Error("no Sensitivity picker on the first stick card");
        var label = rows[1].querySelector(".dz-label");
        if (!label || label.textContent !== SENSITIVITY) throw new Error("the stick's second row's label reads " + JSON.stringify(label && label.textContent));
        return sel;
    }

    // The box that scrolls el.
    function scrollBox(el) {
        var s = el.parentElement;
        while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
        if (!s) throw new Error("no scroll box holds the picker");
        return s;
    }

    // A picker find() gives that is shown and still there half a second
    // later, as a type change draws the section again more than once.
    async function settled(find, what) {
        for (var i = 0; i < 20; i++) {
            var q = await B.waitFor(function () {
                try { var p = find(); return shown(p.boxCombo.box) && p; } catch (e) { return false; }
            }, 10000, what);
            await B.sleep(500);
            if (q.isConnected && shown(q.boxCombo.box)) return q;
        }
        throw new Error(what + " kept being drawn again");
    }

    // The lists PadForge builds anew as it refreshes a slot just made or
    // given another type, the same for two seconds, so no redraw closes a
    // list the checks open.
    async function still(what) {
        var last = "", since = Date.now();
        await B.waitFor(function () {
            var p = padOf(M.root()) || {}, now = ["StickConfigs", "TriggerConfigs", "PickerDeviceFilterEntries"].map(function (k) {
                return list(p[k]).map(function (o) { return o && (o.$id || o.$ref); }).join(",");
            }).join("|");
            if (now !== last) { last = now; since = Date.now(); }
            return Date.now() - since >= 2000;
        }, 20000, what);
    }

    // Where the open list stands against its box.
    function stand(sel, what) {
        var pop = popup();
        if (!pop) throw new Error(what + ": no list is open");
        var pr = pop.getBoundingClientRect(), br = sel.boxCombo.box.getBoundingClientRect();
        return {
            above: pop.classList.contains("above"), top: pr.top - br.bottom, bottom: pr.bottom - br.top,
            left: pr.left - br.left, width: pr.width, boxWidth: br.width, room: innerHeight - br.bottom
        };
    }

    // The list's slide as the click that opened it leaves it, paused and
    // read at fixed times, then run to its end. At each time it must stand
    // where the circle's ease out puts a slide of 90 over 0.167 s, show
    // nothing over the top edge it comes to rest at, and have no fade and
    // no shadow. At its end it has the shadow and no slide. Returns the
    // readings for the notes.
    function slide(what) {
        var pop = popup();
        if (!pop) throw new Error(what + ": no list is open");
        var runs = pop.getAnimations();
        var names = runs.map(function (x) { return x.animationName || "?"; }).join(", ");
        if (runs.length !== 1 || runs[0].animationName !== "ui-drop") throw new Error(what + ": the list opened with " + (names || "no animation"));
        var a = runs[0], rows = [];
        a.pause();
        [0, 30, 60, 100, 140].forEach(function (t) {
            a.currentTime = t;
            var cs = getComputedStyle(pop);
            var m = /matrix\(([^)]*)\)/.exec(cs.transform);
            var ty = m ? parseFloat(m[1].split(",")[5]) : NaN;
            var c = /^inset\(\s*(-?[\d.]+)px/.exec(cs.clipPath);
            var p = t / 167;
            rows.push({
                t: t, ty: ty, clip: c ? parseFloat(c[1]) : NaN, want: -90 * (1 - Math.sqrt(1 - (1 - p) * (1 - p))),
                shadow: cs.boxShadow, opacity: cs.opacity, top: pop.getBoundingClientRect().top + (c ? parseFloat(c[1]) : NaN)
            });
        });
        a.finish();
        var end = getComputedStyle(pop), rest = pop.getBoundingClientRect().top;
        rows.forEach(function (r) {
            var at = what + " at " + r.t + " ms";
            if (!near(r.ty, r.want, 0.5)) throw new Error(at + " stood " + r.ty.toFixed(2) + " from where it rests, not " + r.want.toFixed(2));
            if (!near(r.clip, -r.ty, 0.05)) throw new Error(at + " showed from " + r.clip.toFixed(2) + " down on a slide of " + r.ty.toFixed(2));
            if (!near(r.top, rest, 0.05)) throw new Error(at + " showed its top " + (r.top - rest).toFixed(2) + " from where it rests");
            if (r.shadow !== "none") throw new Error(at + " had a shadow");
            if (r.opacity !== "1") throw new Error(at + " was at opacity " + r.opacity);
        });
        if (end.transform !== "none") throw new Error(what + " still stood moved after its slide");
        if (end.clipPath !== "inset(0px -30px -30px)") throw new Error(what + " is cut to " + end.clipPath + " after its slide");
        // The browser keeps a color's alpha in 8 bits, so 0.135 reads back
        // as 0.133.
        var sh = /^rgba\(32, 32, 32, ([\d.]+)\) 0px 10px 20px 0px$/.exec(end.boxShadow);
        if (!sh || !near(parseFloat(sh[1]), 0.135, 1 / 255)) throw new Error(what + " has the shadow " + end.boxShadow + " after its slide");
        return rows.map(function (r) { return r.t + " ms " + r.ty.toFixed(2); }).join(", ");
    }

    // The open list, once its slide has run (controls.css ui-drop moves
    // it 90 over 0.167 s), so it stands where it rests.
    async function opened(what) {
        var pop = await B.waitFor(popup, 2000, what);
        await B.waitFor(function () { return pop.getAnimations().length === 0; }, 2000, what + "'s opening to run");
        return pop;
    }

    // The name member and each curve member hold name and curve on the
    // page's model and on a fresh connection. curve may list the values
    // that each pass.
    async function holdsCurve(id, nameProp, curveProps, name, curve, what) {
        var curves = [].concat(curve);
        function holds(o) {
            return !!o && o[nameProp] === name && curveProps.every(function (c) { return curves.indexOf(o[c]) >= 0; });
        }
        function reads(o) {
            return (o && o[nameProp]) + " and " + curveProps.map(function (c) { return o && o[c]; }).join(", ");
        }
        try {
            await B.waitFor(function () { return holds(M.byId(id)); }, 6000, what);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": the model reads " + reads(M.byId(id)));
        }
        var f = await B.fresh(), o = f.obj(id);
        if (!holds(o)) throw new Error(what + ": a fresh connection reads " + reads(o));
    }

    // Picks the preset at index from sel's list, then presses the row's
    // reset. The pick writes the preset's curve and the name follows it,
    // and the reset writes Linear (CurveLut.cs 138).
    async function pickAndReset(sel, member, nameProp, curveProps, index, curve, what) {
        var item = firstOf(member);
        if (!item) throw new Error("no " + what + " on the graph");
        var first = sel.options[0].textContent, name = sel.options[index].textContent;
        // A slot made where a deleted slot with a device stood starts at
        // that slot's "0": the device's stored settings hold "0"
        // (PadSetting.cs 225-238, loaded at InputService.cs 8303-8308 at bb59658c8), and
        // the delete's reset sets the view model back to LINEAR
        // (PadViewModel.cs 5562 and 5568-5573) through setters that leave
        // the config items as they were (5787), which take the view model's
        // values only when they are built or synced (5962-6018, 6105-6111).
        // PadForge reads "0" as Linear (CurveLut.cs 48-51, 89 and 167-168).
        await holdsCurve(item.$id, nameProp, curveProps, first, [LINEAR, "0"], what + " at the slot's start");
        var start = M.byId(item.$id)[curveProps[0]];
        await B.comboPick(sel, function (o) { return o.index === index; }, what);
        await holdsCurve(item.$id, nameProp, curveProps, name, curve, what + "'s pick of " + name);
        if (B.comboShows(sel) !== name) throw new Error(what + "'s box shows " + B.comboShows(sel) + " after the pick of " + name);
        var row = sel.closest(".setting-row");
        var reset = row && row.querySelector('button[data-ui="ResetButton"]');
        if (!reset) throw new Error(what + "'s row has no reset");
        B.click(reset, what + "'s reset");
        await holdsCurve(item.$id, nameProp, curveProps, first, LINEAR, what + "'s reset");
        if (B.comboShows(sel) !== first) throw new Error(what + "'s box shows " + B.comboShows(sel) + " after the reset");
        out.notes.push(what + ": the slot started at " + start + ", " + name + " wrote " + curve + ", and the reset put back " + first + ", " + LINEAR);
    }

    async function closeBy(sel, what) {
        await B.press(sel.boxCombo.box, "Escape", what);
        await B.waitFor(function () { return popups() === 0; }, 2000, what + "'s list to close");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline((window.__boxClick || {}).limitMs || 300000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (padOf(root) || list(root.Pads).length) throw new Error("the box lists a slot: the run changes a slot's type, so it runs only on a slot it makes");
        B.step("slot 1");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
        made = true;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[1];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "Sticks & Triggers");
        await still("the new slot's lists to hold still");
        var sel = await B.waitFor(function () {
            try { var q = picker(); return shown(q.boxCombo.box) && q; } catch (e) { return false; }
        }, 10000, "the left trigger's Sensitivity picker");
        if (sel.getAttribute("aria-label") !== SENSITIVITY) throw new Error("the picker is named " + sel.getAttribute("aria-label"));
        if (sel.hasAttribute("data-popup-class") || sel.hasAttribute("data-drop-gap")) throw new Error("the picker is not a stock ComboBox");
        if (!sel.options.length) throw new Error("the picker lists no preset");

        // Under the box: the view's middle leaves the list room under it.
        B.step("the list under its box");
        sel.boxCombo.box.scrollIntoView({ block: "center", inline: "nearest" });
        await B.sleep(150);
        await B.openList(sel.boxCombo.box, "the Sensitivity picker");
        var slid = slide("the list under its box");
        await opened("the Sensitivity picker's list");
        var turn = getComputedStyle(sel.boxCombo.box.querySelector(".ui-combo-chevron .ui-symbol"));
        if (turn.transitionDuration !== "0.167s" || turn.transitionTimingFunction !== "linear")
            throw new Error("the chevron turns over " + turn.transitionDuration + " on " + turn.transitionTimingFunction);
        var s = stand(sel, "under");
        if (s.above) throw new Error("with " + s.room.toFixed(1) + " under the box, the list opened over it");
        if (!near(s.top, 1, 1) || !near(s.left, 0, 1))
            throw new Error("the list under its box stands " + s.top.toFixed(2) + " under it and " + s.left.toFixed(2) + " from its left");
        if (s.width < s.boxWidth - 0.5) throw new Error("the list is " + s.width.toFixed(1) + " wide under a box " + s.boxWidth.toFixed(1) + " wide");
        out.notes.push("under the box: top " + s.top.toFixed(2) + " under it, left " + s.left.toFixed(2) + " from its left, " + s.width.toFixed(1) + " wide on a box " + s.boxWidth.toFixed(1) + " wide");
        out.notes.push("the slide under the box: " + slid);
        await closeBy(sel, "the Sensitivity picker");

        // Presses outside the open list with the real mouse, at a point
        // off the list and its box. Each closes the list, raising its close
        // once, and the press reaches nothing there. A left or middle press
        // raises no click, and the next press lands. A right press's
        // release goes on, and its context menu reaches what is under the
        // pointer.
        B.step("presses outside the open list");
        var counted = {}, kinds = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick", "contextmenu"];
        function count(e) { counted[e.type] = (counted[e.type] || 0) + 1; }
        function shuts() { shutCount++; }
        var shutCount = 0, pressNotes = [];
        var presses = [["left", 1], ["middle", 4], ["right", 2]];
        for (var pn = 0; pn < presses.length; pn++) {
            var which = presses[pn][0], mask = presses[pn][1];
            await B.openList(sel.boxCombo.box, "the Sensitivity picker");
            var pop0 = await opened("the Sensitivity picker's list before the " + which + " press");
            var px = 20, py = 20, hit = document.elementFromPoint(px, py);
            if (!hit || pop0.contains(hit) || sel.boxCombo.box.contains(hit)) throw new Error("no point off the list and its box");
            counted = {};
            shutCount = 0;
            kinds.forEach(function (k) { hit.addEventListener(k, count); });
            sel.addEventListener("dropdownclosed", shuts);
            try {
                await B.mouse("mouseMoved", px, py, 0);
                await B.mouse("mousePressed", px, py, mask, 0, which);
                await B.mouse("mouseReleased", px, py, 0, 0, which);
                await B.sleep(200);
            } finally {
                kinds.forEach(function (k) { hit.removeEventListener(k, count); });
                sel.removeEventListener("dropdownclosed", shuts);
            }
            var tally = kinds.map(function (k) { return k + " " + (counted[k] || 0); }).join(", ");
            if (popups()) throw new Error("the list stayed open after a " + which + " press outside it");
            if (shutCount !== 1) throw new Error("the " + which + " press outside raised " + shutCount + " closes");
            if (counted.pointerdown || counted.mousedown) throw new Error("the " + which + " press outside reached the page: " + tally);
            if (which !== "right" && (counted.pointerup || counted.mouseup || counted.click || counted.auxclick))
                throw new Error("the " + which + " press outside let its release through: " + tally);
            if (which === "right" && counted.contextmenu !== 1) throw new Error("the right press's release raised no context menu under the pointer: " + tally);
            pressNotes.push(which + ": " + tally);
        }
        out.notes.push("presses outside the open list, as the point under them heard them: " + pressNotes.join("; "));
        await B.mouse("mouseMoved", 1, 1, 0);
        var br0 = sel.boxCombo.box.getBoundingClientRect();
        await B.mouse("mouseMoved", br0.left + br0.width / 2, br0.top + br0.height / 2, 0);
        await B.mouse("mousePressed", br0.left + br0.width / 2, br0.top + br0.height / 2, 1);
        await B.mouse("mouseReleased", br0.left + br0.width / 2, br0.top + br0.height / 2, 0);
        await opened("the Sensitivity picker's list on the press after them");
        await closeBy(sel, "the Sensitivity picker");
        rec(6320, "a press of the left, middle or right button outside the open list closes it, raising its close once, and the press reaches "
            + "nothing, as the ComboBox holds the mouse while its list is open and handles a press outside it (wpf ComboBox.cs 219-220, "
            + "1651-1686 and 1688-1709). After a left or middle press no click follows, as a button clicks only on a release while its own "
            + "press holds it (ButtonBase.cs 413-471 and 477-497), and the next press opens the list. A right press's release goes on, and "
            + "its context menu reaches what is under the pointer (PopupControlService.cs 190-210). Pressed with the real mouse");

        // Over the box: the box 8 over the bottom of the view.
        B.step("the list over its box");
        undo = B.toViewBottom(sel.boxCombo.box, "the Sensitivity picker");
        await B.sleep(150);
        await B.openList(sel.boxCombo.box, "the Sensitivity picker");
        slid = slide("the list over its box");
        await opened("the Sensitivity picker's list over its box");
        s = stand(sel, "over");
        if (!s.above) throw new Error("with " + s.room.toFixed(1) + " under the box, the list opened under it");
        if (!near(s.bottom, 1, 1) || !near(s.left, 0, 1))
            throw new Error("the list over its box has its bottom " + s.bottom.toFixed(2) + " from the box's top and its left " + s.left.toFixed(2) + " from the box's");
        out.notes.push("over the box, with " + s.room.toFixed(1) + " under it: the list's bottom " + s.bottom.toFixed(2) + " under the box's top");
        out.notes.push("the slide over the box: " + slid);
        await closeBy(sel, "the Sensitivity picker");
        undo();
        undo = null;
        rec(6320, "the Sensitivity picker's list (6323-6328, a stock ComboBox, wpfui 4.3.0 ComboBox.xaml 263-314) opens with its top 1 under "
            + "the box and its left on the box's, at least the box's width, and where the view has no room under the box, over it with its "
            + "bottom 1 under the box's top: Placement Bottom with VerticalOffset 1, the offset moving the target's corners before they pair "
            + "(wpf Popup.cs 2298, 2343 and 2513-2514), the child's own box lined up inside its 30,0,30,30 margin (2372-2412, "
            + "EffectThicknessDecorator.cs 197-203)");
        rec(6320, "the Sensitivity picker's list slides down 90 over 0.167 s on a circle's ease out, under its box and over it alike, "
            + "showing nothing over the top edge it comes to rest at, with no fade and no shadow until the slide is over, read at 0, 30, "
            + "60, 100 and 140 ms of the slide paused just after the click (wpfui 4.3.0 ComboBox.xaml 337-346, its window the list with "
            + "30,0,30,30 more, 273-276, EffectThicknessDecorator.cs 117-126 and 197-203, PopupAnimation None at 172), and its chevron "
            + "turns over 0.167 s at an even rate (331-336)");

        // A pick and the row's reset (TriggerPreset_SelectionChanged,
        // PadPage.xaml.cs 6416-6425 at bb59658c8, and ResetSensitivityCommand, PadPage.xaml 6329).
        B.step("a trigger preset and its reset");
        await pickAndReset(sel, "TriggerConfigs", "PresetName", ["SensitivityCurve"], 1, SMOOTH, "the trigger's Sensitivity picker");
        rec(6320, "picking Smooth from the list writes the trigger's curve " + SMOOTH + " and its name follows (TriggerPreset_SelectionChanged, "
            + "PadPage.xaml.cs 6416-6425, TriggerConfigItem.cs 32), and the row's reset (6329) puts back Linear, " + LINEAR
            + " (TriggerConfigItem.cs 152), each read on a fresh connection with the box showing the name");

        // The pointer on the box and the list, with the real mouse. Each
        // cell starts with the list closed and the box in the view's
        // middle.
        B.step("a press on the box, held over the items and let go on the box");
        var box = sel.boxCombo.box, first = sel.options[0].textContent, tItem = firstOf("TriggerConfigs");
        if (!tItem) throw new Error("no trigger on the graph");
        box.scrollIntoView({ block: "center", inline: "nearest" });
        await B.sleep(150);
        if (popups()) throw new Error("a list stood open before the pointer's steps");
        var bc = center(box);
        await B.mouse("mouseMoved", bc.x, bc.y, 0);
        await B.mouse("mousePressed", bc.x, bc.y, 1);
        var openPressed = popups(), focusPressed = document.activeElement === box;
        if (openPressed !== 1) throw new Error("the left press held on the closed box left " + openPressed + " lists open");
        if (!focusPressed) throw new Error("the left press on the box left the focus on " + kindOf(document.activeElement));
        var pop1 = await opened("the list the press opened");
        var item1 = pop1.querySelector('.ui-combo-item[data-index="1"]');
        if (!item1) throw new Error("the list has no second item");
        var ic = center(item1), at1 = document.elementFromPoint(ic.x, ic.y);
        if (!at1 || !item1.contains(at1)) throw new Error("the second item is covered at its middle by " + kindOf(at1));
        await B.mouse("mouseMoved", ic.x, ic.y, 1);
        await B.mouse("mouseMoved", bc.x, bc.y, 1);
        await B.mouse("mouseReleased", bc.x, bc.y, 0);
        await B.sleep(150);
        if (popups() !== 1) throw new Error("the release on the box after the items left " + popups() + " lists open");
        if (B.comboShows(sel) !== first) throw new Error("the release on the box picked " + B.comboShows(sel));
        out.notes.push("left press held on the closed box: lists open " + openPressed + ", the box focused " + focusPressed
            + "; let go on the box after the items: lists open " + popups());
        await closeBy(sel, "the Sensitivity picker");
        rec(6320, "a left press on the closed box opens the list as the press goes down and takes the focus to the box, since the box is "
            + "WPF-UI's ToggleButton with ClickMode Press over the ComboBox (wpfui 4.3.0 ComboBox.xaml 242-250, wpf ButtonBase.cs 413-471) "
            + "and the ComboBox takes the focus on a press (ComboBox.cs 1688-1709). A left release over the box leaves the list open, even "
            + "after the pointer has been over the items, as the toggle handles every left release (ButtonBase.cs 477-497) and the "
            + "ComboBox's own handler takes no handled one (Generated/UIElement.cs 731). Pressed with the real mouse");

        B.step("a press on the box let go over an item");
        await B.mouse("mousePressed", bc.x, bc.y, 1);
        var pop2 = await opened("the list the press opened");
        var item2 = pop2.querySelector('.ui-combo-item[data-index="1"]'), pickName = sel.options[1].textContent;
        var i2 = center(item2), heard2 = hear(document, ["pointermove", "pointerup", "mouseup", "click"]);
        try {
            await B.mouse("mouseMoved", i2.x, i2.y, 1);
            await B.mouse("mouseReleased", i2.x, i2.y, 0);
            await B.sleep(200);
        } finally {
            heard2.stop();
        }
        if (popups()) throw new Error("the release over " + pickName + " left the list open");
        if (!heard2.n.pointermove) throw new Error("the page heard no move over the item: " + heard2.tally());
        if (heard2.n.pointerup || heard2.n.mouseup || heard2.n.click) throw new Error("the release over the item reached the page: " + heard2.tally());
        await holdsCurve(tItem.$id, "PresetName", ["SensitivityCurve"], pickName, SMOOTH, "the release over " + pickName);
        if (B.comboShows(sel) !== pickName) throw new Error("the box shows " + B.comboShows(sel) + " after the release over " + pickName);
        var reset2 = sel.closest(".setting-row").querySelector('button[data-ui="ResetButton"]');
        B.click(reset2, "the trigger Sensitivity's reset");
        await holdsCurve(tItem.$id, "PresetName", ["SensitivityCurve"], first, LINEAR, "the reset after the release's pick");
        out.notes.push("let go over " + pickName + ": the document heard " + heard2.tally());
        rec(6320, "a left press on the box held over Smooth and let go there picks Smooth, writing the trigger's curve " + SMOOTH
            + " read on a fresh connection, and closes the list, as the item handles the release (ComboBoxItem.cs 108-117, ComboBox.cs "
            + "1238-1247). The release and its click reach nothing else, while the page heard the moves over the item. Pressed with the "
            + "real mouse");

        B.step("a press on the box held over the items and let go off the list");
        var shut3 = 0;
        function shuts3() { shut3++; }
        await B.mouse("mouseMoved", bc.x, bc.y, 0);
        await B.mouse("mousePressed", bc.x, bc.y, 1);
        var pop3 = await opened("the list the press opened");
        var i3 = center(pop3.querySelector('.ui-combo-item[data-index="1"]'));
        var hit3 = offList(sel, "the release off the list"), heard3 = hear(hit3, ["pointermove", "pointerup", "mouseup", "click"]);
        sel.addEventListener("dropdownclosed", shuts3);
        try {
            await B.mouse("mouseMoved", i3.x, i3.y, 1);
            await B.mouse("mouseMoved", 20, 20, 1);
            await B.mouse("mouseReleased", 20, 20, 0);
            await B.sleep(200);
        } finally {
            heard3.stop();
            sel.removeEventListener("dropdownclosed", shuts3);
        }
        if (popups()) throw new Error("the release off the list after the items left it open");
        if (shut3 !== 1) throw new Error("the release off the list raised " + shut3 + " closes");
        if (B.comboShows(sel) !== first) throw new Error("the release off the list picked " + B.comboShows(sel));
        if (!heard3.n.pointermove) throw new Error("the point off the list heard no move: " + heard3.tally());
        if (heard3.n.pointerup || heard3.n.mouseup || heard3.n.click) throw new Error("the release off the list reached the point under it: " + heard3.tally());
        await holdsCurve(tItem.$id, "PresetName", ["SensitivityCurve"], first, LINEAR, "the release off the list");
        out.notes.push("let go off the list after the items: " + shut3 + " close, the point under it heard " + heard3.tally());
        rec(6320, "a left press on the box held over the items and let go off the list and the box closes the list with nothing picked, "
            + "raising its close once, as the ComboBox closes the list on a left release off its items once the pointer has been over "
            + "them (ComboBox.cs 1745-1760, 1762-1802 and 208). The release and its click reach nothing under the pointer, which heard "
            + "the moves. Pressed with the real mouse");

        B.step("a press on a text box beside the open list");
        await B.mouse("mouseMoved", bc.x, bc.y, 0);
        await B.mouse("mousePressed", bc.x, bc.y, 1);
        await B.mouse("mouseReleased", bc.x, bc.y, 0);
        await opened("the list the press opened");
        if (document.activeElement !== box) throw new Error("the box does not hold the focus before the press beside the list, " + kindOf(document.activeElement) + " does");
        var tbs = Array.prototype.filter.call(document.querySelectorAll("#pad-section-host input"), function (i) {
            var ty = (i.getAttribute("type") || "text").toLowerCase();
            return (ty === "text" || ty === "number") && shown(i) && !i.disabled && !i.closest(".ui-combo");
        });
        var tb = null, tc = null;
        for (var ti = 0; ti < tbs.length && !tb; ti++) {
            var c4 = center(tbs[ti]);
            if (c4.x < 5 || c4.y < 5 || c4.x > innerWidth - 5 || c4.y > innerHeight - 5) continue;
            var at4 = document.elementFromPoint(c4.x, c4.y);
            if (at4 && tbs[ti].contains(at4)) { tb = tbs[ti]; tc = c4; }
        }
        if (!tb) throw new Error("no text box in the view beside the open list");
        var heard4 = hear(tb, ["pointermove", "pointerdown", "mousedown", "pointerup", "mouseup", "click", "focus"]);
        try {
            await B.mouse("mouseMoved", tc.x, tc.y, 0);
            await B.mouse("mousePressed", tc.x, tc.y, 1);
            await B.mouse("mouseReleased", tc.x, tc.y, 0);
            await B.sleep(200);
        } finally {
            heard4.stop();
        }
        if (popups()) throw new Error("the press on the text box left the list open");
        if (document.activeElement !== box) throw new Error("the press on the text box moved the focus to " + kindOf(document.activeElement));
        if (!heard4.n.pointermove) throw new Error("the text box heard no move: " + heard4.tally());
        if (heard4.n.pointerdown || heard4.n.mousedown || heard4.n.pointerup || heard4.n.mouseup || heard4.n.click || heard4.n.focus)
            throw new Error("the press beside the list reached the text box: " + heard4.tally());
        out.notes.push("a press on a text box beside the open list: the box focused " + (document.activeElement === box) + ", the text box heard " + heard4.tally());
        rec(6320, "a left press on a text box beside the open list closes the list and leaves the focus on the list's box. The text box "
            + "hears no press, release, click or focus, only the moves, as the ComboBox holds the mouse while its list is open and handles "
            + "the press (ComboBox.cs 219-220 and 1688-1709). Pressed with the real mouse");

        B.step("a held press outside the list, with a script's click and a key while it is held");
        await B.mouse("mouseMoved", bc.x, bc.y, 0);
        await B.mouse("mousePressed", bc.x, bc.y, 1);
        await B.mouse("mouseReleased", bc.x, bc.y, 0);
        await opened("the list the press opened");
        var hit5 = offList(sel, "the held press"), heard5 = hear(hit5, ["pointermove", "pointerup", "mouseup", "click"]);
        var probe = document.createElement("div"), probeClicks = 0, shutHeld = false;
        probe.addEventListener("click", function () { probeClicks++; });
        document.body.appendChild(probe);
        try {
            await B.mouse("mouseMoved", 20, 20, 0);
            await B.mouse("mousePressed", 20, 20, 1);
            shutHeld = popups() === 0;
            probe.click();
            hit5.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", code: "ShiftLeft", bubbles: true, cancelable: true }));
            hit5.dispatchEvent(new KeyboardEvent("keyup", { key: "Shift", code: "ShiftLeft", bubbles: true, cancelable: true }));
            await B.mouse("mouseReleased", 20, 20, 0);
            await B.sleep(200);
        } finally {
            heard5.stop();
            probe.remove();
        }
        if (!shutHeld) throw new Error("the held press outside left the list open");
        if (probeClicks !== 1) throw new Error("a script's click() during the held press landed " + probeClicks + " times");
        if (!heard5.n.pointermove) throw new Error("the point off the list heard no move: " + heard5.tally());
        if (heard5.n.pointerup || heard5.n.mouseup || heard5.n.click) throw new Error("the held press's release reached the point under it: " + heard5.tally());
        out.notes.push("a held press outside: the script's click landed " + probeClicks + " time, and the point under the press heard " + heard5.tally());
        rec(6320, "while a left press outside the open list is held, a script's click() lands and a key changes nothing: the press's "
            + "release and click still reach nothing under the pointer, which heard the moves, as the ComboBox took the press and a button "
            + "clicks only on a release while its own press holds it (ComboBox.cs 1688-1709, ButtonBase.cs 413-471 and 477-497). Pressed "
            + "with the real mouse");

        B.step("the window's blur while the list is open");
        await B.mouse("mouseMoved", bc.x, bc.y, 0);
        await B.mouse("mousePressed", bc.x, bc.y, 1);
        await B.mouse("mouseReleased", bc.x, bc.y, 0);
        await opened("the list the press opened");
        if (document.activeElement !== box) throw new Error("the box does not hold the focus before the blurs, " + kindOf(document.activeElement) + " does");
        var shut6 = 0;
        function shuts6() { shut6++; }
        sel.addEventListener("dropdownclosed", shuts6);
        var afterBoxBlur = -1;
        try {
            box.dispatchEvent(new FocusEvent("blur"));
            await B.sleep(150);
            afterBoxBlur = popups();
            window.dispatchEvent(new FocusEvent("blur"));
            await B.sleep(150);
        } finally {
            sel.removeEventListener("dropdownclosed", shuts6);
        }
        if (afterBoxBlur !== 1) throw new Error("the box's own blur, with the box keeping the focus, left " + afterBoxBlur + " lists open");
        if (popups()) throw new Error("the window's blur left the list open");
        if (shut6 !== 1) throw new Error("the window's blur raised " + shut6 + " closes");
        out.notes.push("the box's own blur: lists open " + afterBoxBlur + "; the window's blur: lists open " + popups() + ", " + shut6 + " close");
        rec(6320, "the open list closes when the page's window loses the focus, raising its close once, while a blur of the box alone, "
            + "with the box keeping the focus, leaves it open: WPF deactivates the keyboard when its window loses the focus "
            + "(HwndKeyboardInputProvider.cs 325-363 and 697-726, KeyboardDevice.cs 949-959), and the ComboBox closes its list as the "
            + "focus leaves it (ComboBox.cs 1109-1128). The run raises the blurs");

        // A redraw while the list is open, with the section unscrolled, so
        // the redraw moves no scroll and no scroll closes the list
        // (controls.js, kinds.ComboBox scrolled). The picker is the left
        // stick's Sensitivity (PadPage.xaml 5126-5135), which shows there.
        B.step("a redraw while the list is open");
        var host = scrollBox(sel.boxCombo.box);
        host.scrollTop = 0;
        await B.sleep(150);
        var stick = stickPicker();
        var closes = 0;
        stick.addEventListener("dropdownclosed", function () { closes++; });
        await B.openList(stick.boxCombo.box, "the stick's Sensitivity picker");
        await opened("the stick's Sensitivity picker's list");
        if (host.scrollTop !== 0) throw new Error("the section scrolled to " + host.scrollTop + " for the stick's picker");
        M.invoke(M.root(), "ChangeSlotType", { PadIndex: 0, Type: "PlayStation" });
        await B.waitFor(function () { return !stick.isConnected; }, 10000, "the section drawn again for the new type");
        await still("the slot's lists to hold still after the new type");
        var stick2 = await settled(stickPicker, "the new section's stick Sensitivity picker");
        if (host.scrollTop !== 0) throw new Error("the redraw scrolled the section to " + host.scrollTop);
        if (popups() !== 0) throw new Error("the list stays open after a redraw took its box off the page (" + popups() + " popups, " + closes + " closes)");
        if (closes !== 1) throw new Error("the list gone with its box raised " + closes + " closes");
        await B.openList(stick2.boxCombo.box, "the new stick Sensitivity picker");
        await opened("the new stick Sensitivity picker's list");
        if (popups() !== 1) throw new Error(popups() + " lists stand open");
        await closeBy(stick2, "the new stick Sensitivity picker");
        out.notes.push("a redraw with the section unscrolled: " + closes + " close, " + popups() + " lists open after the new picker's closed");
        B.step("a stick preset and its reset");
        await pickAndReset(stick2, "StickConfigs", "PresetNameBoth", ["SensitivityCurveX", "SensitivityCurveY"], 2, AGGRESSIVE, "the stick's Sensitivity picker");
        rec(5126, "picking Aggressive from the list writes both of the stick's curves " + AGGRESSIVE + " and PresetNameBoth follows "
            + "(StickPresetBoth_SelectionChanged, PadPage.xaml.cs 6392-6403, StickConfigItem.cs 114-129), and the row's reset (5134) puts back "
            + "Linear, " + LINEAR + ", on both (StickConfigItem.cs 710), each read on a fresh connection with the box showing the name");
        rec(5126, "a list open while a redraw takes its picker off the page closes, raising its close once, and the new picker opens a list of "
            + "its own: the ComboBox holds the mouse while its list is open (wpf ComboBox.cs 219-220), the mouse lets go of an element that "
            + "leaves its window (MouseDevice.cs 688-746 and 787-801), and the ComboBox closes as it loses the mouse (1651-1686)");

        // The mouse also lets go of an element that turns disabled or stops
        // showing (MouseDevice.cs 748-760 and 833-861), so the list closes
        // then too, raising its close once each time.
        B.step("a list whose select turns disabled, then whose box stops showing");
        var shut = 0;
        stick2.addEventListener("dropdownclosed", function () { shut++; });
        await B.openList(stick2.boxCombo.box, "the stick's Sensitivity picker");
        await opened("the stick's Sensitivity picker's list");
        stick2.disabled = true;
        try {
            await B.waitFor(function () { return popups() === 0; }, 2000, "the list to close as its select turned disabled");
            await B.sleep(100);
            if (shut !== 1) throw new Error("the list closed as its select turned disabled raised " + shut + " closes");
        } finally {
            stick2.disabled = false;
            if (window.UI && window.UI.refresh) window.UI.refresh(stick2);
        }
        var stickCard = stick2.closest(".stick-card");
        if (!stickCard) throw new Error("the stick's picker stands in no stick card");
        await B.openList(stick2.boxCombo.box, "the stick's Sensitivity picker");
        await opened("the stick's Sensitivity picker's list");
        stickCard.style.display = "none";
        try {
            await B.waitFor(function () { return popups() === 0; }, 2000, "the list to close as its box stopped showing");
            await B.sleep(100);
            if (shut !== 2) throw new Error("the list closed as its box stopped showing raised " + (shut - 1) + " closes");
        } finally {
            stickCard.style.display = "";
        }
        out.notes.push("the stick's list closed, raising its close once, as its select turned disabled and as its card stopped showing");
        rec(5126, "a list open while its select turns disabled closes, and one open while its box stops showing closes, each raising its close "
            + "once: the mouse lets go of an element that is no longer enabled or no longer showing (wpf MouseDevice.cs 748-760 and 833-861), "
            + "and the ComboBox closes as it loses the mouse (ComboBox.cs 1651-1686)");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (undo) undo();
            if (focused) await B.focusPage(false);
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
                var f9 = await B.fresh();
                out.notes.push("clean-up: a fresh connection lists " + list((f9.obj(M.root().$id) || {}).Pads).length + " pads");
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
