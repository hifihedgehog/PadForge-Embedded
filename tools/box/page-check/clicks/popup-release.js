// Checks what closes the page's popups that do not stay open and its menus,
// and what the press that closes one leaves behind it, with the real mouse
// (pages/pad-kit.js holdMouse and pages/profiles.js contextMenu).
//
// Such a popup holds the mouse (wpf 3cff265 Popup.cs 1134-1177). A left or
// right press outside it closes it, and so does a left or right release
// outside it, after a press inside on a part that takes no mouse, such as
// its border or its head (1064-1100 and 1102-1132). A left press on a
// button, a check box or a text box gives that part the mouse, so its
// release closes nothing wherever it lands (ButtonBase.cs 413-471,
// TextEditorMouse.cs). A menu closes the same way (MenuBase.cs 53-54 and
// 151-180), and its items take no mouse. The left release that closes one
// reaches nothing. A right press or release that closes one lets the mouse
// go first (Popup.cs 1668-1695, MenuBase.cs 862-865), so the release goes on
// and raises the context menu of what is under the pointer
// (PopupControlService.cs 190-210).
//
// The run works a stand-in popup and a stand-in button's menu through the
// kit's own calls, each in a left-to-right and a right-to-left box, then
// a profile's menu, a point of a stick's curve, which only a press of its own
// takes, the pad page's device filter, the menu of the mapping list's layer
// tabs and the rename popup. It makes slot 1 with a layer as layer-tabs.js does
// when the box lists no slot, and deletes it at the end, whatever happened
// before. The notes give event kinds, counts and PadForge's words only.
(async function () {
    "use strict";
    var B = window.BoxClick, K = window.BoxPadKit, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml"), nodes = [], fails = [], made = false, mask = null, startHash = location.hash;
    var KINDS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "auxclick", "contextmenu"];

    function list(v) { return Array.isArray(v) ? v : []; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function shown(n) { return !!n && n.getClientRects().length > 0; }
    function off(what) { fails.push(what); }
    function mid(n) { var r = n.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }
    var reached = {};
    function got(e) { if (e.isTrusted) reached[e.type] = (reached[e.type] || 0) + 1; }
    function tally() { return KINDS.filter(function (k) { return reached[k]; }).map(function (k) { return k + " " + reached[k]; }).join(", ") || "nothing"; }

    // Moves the mouse, which the browser reports only where it moves.
    var last = [-1, -1], moves = 0;
    async function move(at, bit, w) {
        var x = Math.round(at[0]), y = Math.round(at[1]);
        if (x === last[0] && y === last[1]) return;
        last = [x, y];
        moves++;
        await B.mouse("mouseMoved", x, y, bit || 0, 0, w);
    }
    async function down(w) { await B.mouse("mousePressed", last[0], last[1], w === "right" ? 2 : 1, 0, w); }
    async function up(w) { await B.mouse("mouseReleased", last[0], last[1], 0, 0, w); }
    // Browsers on Linux and macOS raise a right press's context menu with the
    // press, which leaves none for the release.
    var menuWithPress = false;
    // A press at from, drawn to the point to, and let go there.
    async function draw(from, to, which) {
        var w = which || "left", bit = w === "right" ? 2 : 1;
        // A press on selected words would start the browser's own drag.
        getSelection().removeAllRanges();
        await move(from);
        reached = {};
        await down(w);
        await move([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], bit, w);
        await move(to, bit, w);
        if (reached.contextmenu) menuWithPress = true;
        reached = {};
        await up(w);
        await B.sleep(120);
        return tally();
    }
    // A whole press at a point, with the events of it that reach the page.
    async function press(at, which) {
        await move(at);
        reached = {};
        await down(which || "left");
        await up(which || "left");
        await B.sleep(120);
        return tally();
    }
    function el(tag, css, words, into) {
        var n = document.createElement(tag);
        n.style.cssText = css;
        if (words) n.textContent = words;
        into.appendChild(n);
        return n;
    }

    // A popup with 24 of its own surface round a head, a button, a check box
    // in its label and a text box, held by the kit while it is up.
    function standIn(rtl) {
        var p = el("div", "position:fixed;z-index:60;left:200px;top:200px;width:300px;padding:24px;background:#444;user-select:none", "", document.body);
        p.dir = rtl ? "rtl" : "ltr";
        nodes.push(p);
        var s = { el: p, closed: 0, head: el("div", "height:24px", "Head", p) };
        s.button = el("button", "display:block;height:30px;width:120px", "Button", p);
        s.label = el("label", "display:block;height:30px", "", p);
        s.check = el("input", "", "", s.label);
        s.check.type = "checkbox";
        el("span", "", "Check", s.label);
        s.dead = el("button", "display:block;height:30px;width:120px", "Off", p);
        s.dead.disabled = true;
        s.text = el("input", "display:block;height:26px;width:200px", "", p);
        s.text.value = "Some words to select";
        s.release = K.holdMouse(p, function () { s.closed++; s.release(); p.remove(); });
        return s;
    }

    KINDS.forEach(function (k) { document.addEventListener(k, got, true); });
    try {
        B.deadline(args.limitMs || 240000);
        await B.focusPage(true);
        var away = [700, 420];

        for (var d = 0; d < 2; d++) {
            var rtl = d === 1, tag = rtl ? " right to left" : "";
            B.step("a stand-in popup" + tag);
            var s = standIn(rtl), r = s.el.getBoundingClientRect(), edge = [r.left + 6, r.top + 6];

            // What takes the mouse keeps the popup open.
            var parts = [["the button", s.button], ["the check box", s.label], ["the text box", s.text]];
            for (var i = 0; i < parts.length; i++) {
                await draw(mid(parts[i][1]), away);
                if (s.closed) { off("the popup" + tag + " closed on a release after a press on " + parts[i][0]); s = standIn(rtl); }
            }
            // A press and release inside leaves it open, by the left button and
            // the right.
            await draw(edge, [edge[0] + 40, edge[1]]);
            await draw(edge, [edge[0] + 40, edge[1]], "right");
            if (s.closed) { off("the popup" + tag + " closed on a press and release inside"); s = standIn(rtl); }

            var told = [];
            var starts = [["its border", function (x) { return edge; }], ["its head", function (x) { return mid(x.head); }], ["its disabled button", function (x) { return mid(x.dead); }]];
            for (var j = 0; j < starts.length; j++) {
                var heard = await draw(starts[j][1](s), away);
                if (s.closed !== 1) off("the popup" + tag + " closed " + s.closed + " times on a left release after a press on " + starts[j][0]);
                if (heard !== "nothing") off("the left release" + tag + " after a press on " + starts[j][0] + " reached the page: " + heard);
                told.push(starts[j][0] + " " + s.closed);
                if (!s.closed) { s.release(); s.el.remove(); }
                s = standIn(rtl);
            }
            // The right button is taken by no part, the button too.
            var rightHeard = await draw(mid(s.button), away, "right");
            if (s.closed !== 1) off("the popup" + tag + " closed " + s.closed + " times on a right release after a right press on its button");
            else if (!menuWithPress && rightHeard.indexOf("contextmenu 1") < 0) off("the right release" + tag + " that closed the popup raised no context menu: " + rightHeard);
            told.push("a right press on its button " + s.closed);
            if (!s.closed) { s.release(); s.el.remove(); }

            // A right press outside closes it, and its release goes on.
            s = standIn(rtl);
            await move(away);
            reached = {};
            await down("right");
            var closedAt = s.closed;
            await up("right");
            await B.sleep(120);
            if (closedAt !== 1) off("a right press outside" + tag + " closed the popup " + closedAt + " times");
            if (reached.pointerdown || reached.mousedown) off("a right press outside" + tag + " reached the page: " + tally());
            if (reached.contextmenu !== 1) off("a right press outside" + tag + " raised no context menu: " + tally());
            out.notes.push("a stand-in popup" + tag + ": closes on the release outside after a press on " + told.join(", ") + "; a right press outside: the page heard " + tally());
            if (!s.closed) { s.release(); s.el.remove(); }
        }

        // The kit's menu, whose items take no mouse. Its item must not run.
        for (var m = 0; m < 2; m++) {
            var mt = m === 1 ? " right to left" : "";
            B.step("a stand-in menu" + mt);
            var host = el("button", "position:fixed;left:300px;top:200px;width:120px;height:30px", "Menu", document.body);
            host.dir = m === 1 ? "rtl" : "ltr";
            nodes.push(host);
            var ran = 0, words = [];
            for (var w = 0; w < 3; w++) {
                K.contextMenu(host, [{ words: "First", enabled: true, run: function () { ran++; } }, { words: "Second", enabled: true, run: function () { ran++; } }]);
                await B.sleep(260);
                var item = document.querySelector(".kit-menu-popup .kit-menu-item");
                if (!item) throw new Error("the stand-in menu shows no item");
                var h2;
                if (w === 2) h2 = await press(away, "right");
                else h2 = await draw(mid(item), away, w === 1 ? "right" : "left");
                var open = !!document.querySelector(".kit-menu-popup"), name = ["a left press on an item, let go outside", "a right press on an item, let go outside", "a right press outside"][w];
                if (open) off("the menu" + mt + " stayed open after " + name);
                if (w === 0 ? h2 !== "nothing" : !reached.contextmenu && !(w === 1 && menuWithPress)) off("the menu" + mt + " after " + name + ": the page heard " + h2);
                words.push(name + ": " + (open ? "open" : "closed") + ", the page heard " + h2);
                if (open) document.querySelector(".kit-menu").dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
                await B.sleep(40);
            }
            if (ran) off("the menu" + mt + " ran " + ran + " items");
            out.notes.push("a stand-in menu" + mt + ": " + words.join("; "));
        }

        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");

        // The menu of a profile's card (pages/profiles.js), on its first item
        // and outside it.
        B.step("a profile's menu");
        location.hash = "#/profiles";
        var card = await B.waitFor(function () { var x = document.querySelector(".pr-more"); return shown(x) && x; }, 10000, "a profile's More");
        await B.sleep(400);
        function prMenu() { return document.querySelector(".pr-menu-popup"); }
        var prWords = [];
        for (var q = 0; q < 2; q++) {
            await press(mid(card));
            await B.waitFor(prMenu, 3000, "the profile's menu");
            await B.sleep(260);
            var pm = prMenu().getBoundingClientRect(), outside = [pm.left > 200 ? pm.left - 120 : pm.right + 120, pm.bottom + 60 < innerHeight ? pm.bottom + 60 : pm.top - 60];
            var h3 = q === 0 ? await draw(mid(prMenu().querySelector(".pr-menu-item")), outside) : await press(outside, "right");
            if (prMenu()) off("the profile's menu stayed open after " + (q === 0 ? "a left press on an item, let go outside" : "a right press outside"));
            if (q === 0 ? h3 !== "nothing" : reached.contextmenu !== 1 || reached.pointerdown) off("the profile's menu, " + (q === 0 ? "a left release" : "a right press") + " outside: the page heard " + h3);
            prWords.push((q === 0 ? "a left release outside: " : "a right press outside: ") + (prMenu() ? "open" : "closed") + ", the page heard " + h3);
        }
        out.notes.push("a profile's menu: " + prWords.join("; "));

        // The pad page's own, on a slot with a layer.
        B.step("slot 1");
        if (list(root.Pads).length) throw new Error("the box lists a slot");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        function pad() { return list(M.root().Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
        await B.waitFor(pad, 10000, "slot 1 on the graph");
        made = true;
        location.hash = "#/pad/1";
        await B.waitFor(function () { return document.querySelector("#pad-section-host .pm-toggle"); }, 15000, "the Mappings section");
        // The box builds the page's lists anew for a while after a visit.
        var ids = "", since = Date.now();
        await B.waitFor(function () {
            var p = pad(), n = !p ? "" : ["StickConfigs", "TriggerConfigs", "PickerDeviceFilterEntries"].map(function (k) {
                return list(p[k]).map(function (x) { var o = deref(x); return o && o.$id; }).join(",");
            }).join(";");
            if (n !== ids) { ids = n; since = Date.now(); }
            return ids !== "" && Date.now() - since >= 2000;
        }, 20000, "the slot's lists to hold still");

        // A right press on a point of a curve takes the point (PadForge's
        // Canvas_MouseRightButtonDown). While a popup is open the press goes
        // to it, so the point stays.
        B.step("a curve's point");
        B.click(document.querySelectorAll(".section-strip-button")[1], "Sticks & Triggers");
        function stick() { return deref(list(pad().StickConfigs)[0]); }
        // The stick's curves stand in its card's More.
        var fold = await B.waitFor(function () { var x = document.querySelector(".stick-card .more-row"); return shown(x) && x; }, 8000, "the stick's More");
        if (!shown(fold.querySelector(".curve-editor-canvas"))) (fold.querySelector("button, [role=button], [aria-expanded]") || fold).click();
        await B.waitFor(function () { return shown(document.querySelector(".curve-editor-canvas")); }, 5000, "a curve");
        var bent = "-1,-1;0,0.3;1,1", was = stick().SensitivityCurveX;
        M.set(stick(), "SensitivityCurveX", bent);
        await B.waitFor(function () { return stick().SensitivityCurveX === bent; }, 5000, "the bent curve");
        await B.sleep(500);
        var curve = document.querySelector(".curve-editor-canvas");
        curve.scrollIntoView({ block: "center" });
        await B.sleep(200);
        var cr = curve.getBoundingClientRect(), point = [cr.left + cr.width / 2, cr.top + cr.height / 2 - 0.3 * cr.height / 2];
        var over = el("div", "position:fixed;z-index:60;left:4px;top:4px;width:60px;height:40px;background:#444", "", document.body), letGo = null, shut = 0;
        nodes.push(over);
        letGo = K.holdMouse(over, function () { shut++; letGo(); over.remove(); });
        await press(point, "right");
        await B.sleep(700);
        var stays = stick().SensitivityCurveX === bent, raised = reached.contextmenu || 0;
        await press(point, "right");
        await B.sleep(700);
        var goes = stick().SensitivityCurveX !== bent;
        out.notes.push("a curve's point: a right press that closed a popup " + shut + " time, with " + raised + " context menu raised on it, " + (stays ? "left it" : "took it") + ", the next " + (goes ? "took it" : "left it"));
        if (shut !== 1 || !raised || !stays) off("a right press on a curve's point that closed a popup");
        if (!goes) off("a right press on a curve's point");
        M.set(stick(), "SensitivityCurveX", was);
        document.querySelectorAll(".section-strip-button")[0].click();
        await B.waitFor(function () { return document.querySelector("#pad-section-host .pm-toggle"); }, 8000, "the Mappings section again");
        await B.sleep(300);

        var words2 = document.querySelectorAll("#pad-section-host [role=radio]"), toList = null;
        for (var t = 0; t < words2.length; t++) if (words2[t].textContent.trim() === "List") toList = words2[t];
        if (toList) { B.click(toList, "List"); await B.sleep(400); }
        var filter = document.querySelector("#pad-section-host .pm-toggle");
        if (!shown(filter)) throw new Error("the filter button does not show");

        B.step("the device filter");
        function pop() { var p = document.querySelector(".pm-filter-pop"); return shown(p) ? p : null; }
        async function openFilter() {
            await press(mid(filter));
            await B.waitFor(pop, 3000, "the filter's popup");
            await B.sleep(60);
        }
        await openFilter();
        var boxes = pop().querySelectorAll("label").length;
        await draw(mid(pop().querySelector(".pm-filter-head")), away);
        var fClosed = !pop(), pressed = filter.getAttribute("aria-pressed");
        if (!fClosed) off("the device filter stayed open on a release outside after a press on its head");
        else if (pressed !== "false") off("the device filter's button still reads pressed");
        if (!pop()) await openFilter();
        await draw(mid(pop().querySelector("label")), away);
        var kept = !!pop();
        if (!kept) off("the device filter closed on a release outside after a press on its first box");
        out.notes.push("the device filter with " + boxes + " box: head then outside " + (fClosed ? "closed" : "open") + ", first box then outside " + (kept ? "open" : "closed"));
        if (pop()) await press(away);
        await B.sleep(60);

        // A layer, as layer-tabs.js adds one.
        B.step("a layer");
        M.invoke(pad(), "AddShiftLayer_Click");
        var win = await B.waitFor(function () { var x = pad().ShiftDialog; return x && typeof x === "object" && M.byId(x.$id); }, 8000, "the Shift Layer window");
        M.set(win, "LayerNameBoxText", "PageCheckA");
        await B.waitFor(function () { return M.byId(win.$id).LayerNameBoxText === "PageCheckA"; }, 5000, "the window's name");
        var pick = null;
        list(M.byId(win.$id).InputComboGroups).some(function (g) { var it = list((deref(g) || {}).Items); if (it.length) { pick = it[0]; return true; } return false; });
        if (!pick) throw new Error("the window's input picker lists no input");
        M.set(M.byId(win.$id), "InputComboSelectedItem", pick);
        await B.waitFor(function () { return M.byId(win.$id).InputPlaceholderVisible === false; }, 5000, "the picked input");
        M.invoke(M.byId(win.$id), "SaveButton_Click");
        await B.waitFor(function () { return !pad().ShiftDialog; }, 8000, "Save to close the window");
        mask = await B.waitFor(function () { var a = pad().ActiveLayerMask; return a && a !== "Base" && a; }, 8000, "the new layer");
        function tab(k) { return document.querySelector('button.segment[data-mask="' + k + '"]'); }
        await B.waitFor(function () { return shown(tab("Base")) && shown(tab(mask)); }, 5000, "the tabs");
        await B.sleep(500);

        // A right press on a tab while another tab's menu is open closes the
        // menu and opens that tab's at the pointer.
        B.step("a right press on a tab while a menu is open");
        async function right(at) {
            await press(at, "right");
            await B.sleep(200);
        }
        function menuAt() { var x = document.querySelector(".kit-menu-popup .kit-menu"); return x ? x.getBoundingClientRect() : null; }
        var c1 = mid(tab(mask)), c0 = mid(tab("Base"));
        c0 = [Math.round(c0[0]) + 7, Math.round(c0[1]) + 3];
        await right([Math.round(c1[0]), Math.round(c1[1])]);
        var a1 = menuAt();
        if (!a1) throw new Error("a right press on the layer's tab opened no menu");
        // The layer's menu may lie over the Base tab, so the press goes to a
        // point of the tab outside it.
        if (c0[0] > a1.left && c0[0] < a1.right && c0[1] > a1.top && c0[1] < a1.bottom) throw new Error("the layer's menu covers the Base tab");
        await right(c0);
        var a0 = menuAt(), rtlPage = getComputedStyle(document.body).direction === "rtl";
        var atPointer = !!a0 && Math.abs((rtlPage ? a0.right : a0.left) - c0[0]) <= 1.5 && Math.abs(a0.top - c0[1]) <= 1.5;
        out.notes.push("a right press on the Base tab with the layer's menu open: " + (a0 ? "a menu " + (atPointer ? "at the pointer" : "off the pointer by "
            + Math.round((rtlPage ? a0.right : a0.left) - c0[0]) + "," + Math.round(a0.top - c0[1])) : "no menu"));
        if (!atPointer) off("a right press on a tab while a menu is open opened " + (a0 ? "its menu off the pointer" : "no menu"));
        if (a0) await press(away);
        await B.waitFor(function () { return !menuAt(); }, 2000, "the tab's menu to close");

        // The rename popup, which the box opens and closes.
        B.step("the rename popup");
        async function rename() {
            await right([Math.round(c1[0]), Math.round(c1[1])]);
            await press(mid(document.querySelectorAll(".kit-menu-popup .kit-menu-item")[1]));
            var x = await B.waitFor(function () { var y = document.querySelector(".pm-rename-pop:not(.closing)"); return shown(y) && y; }, 8000, "the rename popup");
            await B.sleep(250);
            return x;
        }
        // A press on the box first, since it opens with its text selected and
        // a press on selected words starts the browser's own drag.
        var rn = await rename(), rb = rn.getBoundingClientRect();
        await press(mid(rn.querySelector(".pm-rename-box")));
        await draw(mid(rn.querySelector(".pm-rename-box")), [rb.left + 40, rb.bottom + 60]);
        await B.sleep(400);
        var held = shown(document.querySelector(".pm-rename-pop:not(.closing)"));
        if (!held) { off("the rename popup closed as its text was selected past its edge"); rn = await rename(); }
        await draw([rb.left + 4, rb.top + 4], [rb.left + 40, rb.bottom + 60]);
        var gone = true;
        try { await B.waitFor(function () { return !document.querySelector(".pm-rename-pop"); }, 1500, "the rename popup to close"); } catch (e) { gone = false; }
        if (!gone) {
            off("the rename popup stayed open on a release outside after a press on its border");
            await B.press(rn.querySelector(".pm-rename-box"), "Escape", "the rename popup's box");
            await B.waitFor(function () { return !document.querySelector(".pm-rename-pop"); }, 5000, "Escape to close the rename popup");
        }
        out.notes.push("the rename popup: its text selected past its edge " + (held ? "left it open" : "closed it") + ", its border then outside " + (gone ? "closed it" : "left it open"));

        if (fails.length) throw new Error(fails.length + " off WPF's: " + fails.join("; "));
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
        out.notes.push("after " + moves + " moves, the last to " + last.join(",") + ", off before the stop: " + fails.length + (fails.length ? ": " + fails.join("; ") : ""));
    } finally {
        KINDS.forEach(function (k) { document.removeEventListener(k, got, true); });
        nodes.forEach(function (n) { n.remove(); });
        try {
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !list(M.root().Pads).length; }, 10000, "the slot's delete");
            }
            location.hash = startHash;
            await B.focusPage(false);
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    return out;
})()
