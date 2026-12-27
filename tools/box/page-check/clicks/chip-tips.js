// Checks the pipeline chips' tooltips on a box (Views/PadPage.xaml
// 3256-3497) with the real mouse, and the Invert chip's press. The page
// draws a chip's tooltip as PadForge does (pages/pad-mappings.js,
// chipTipContent, and pages/pad-mappings.css): WPF-UI's ToolTip at 420
// (wpfui ToolTip.xaml 13-65, App.xaml 1589-1604 at bb59658c8), the cold flame and the
// chip's word over the rows of PipelineTipRowTemplate (3281-3319). It runs
// as WPF's tooltip service runs one (PopupControlService.cs in the wpf
// clone): 1000 after the pointer comes onto a chip, at once in the 100
// after another closed, 73 after the last move while another is up and
// the pointer is inside its hull, open while the pointer stays inside the
// hull of the chip and the popup, closed by a press. It goes under the
// pointer's box, 22 under the pointer, and lets the pointer through.
//
// The run needs slot 1 with mapped rows for both right stick axes, and the
// left stick's curves linear. It turns Invert on for the two right stick
// rows, which shows the Invert chip, and gives the left stick the Smooth
// curve, which shows the Curve chip (PadViewModel.cs 2378-2426). With no
// controller attached the sticks sit centered, so neither changes what the
// PC reads in any way that matters, where a button row's Invert would
// press that button on the PC. Everything is set back at the end and read
// back on a fresh connection.
//
// A device header and the "+N" tail, both TipHeader (3283), show only when
// rows from more than one device own a chip or more than 20 rows own one
// (BuildPipelineTipRows, PadViewModel.cs 2626-2687). The test slot has
// one device, and 16 of its 22 rows are buttons, so neither shows here.
//
// The notes name no slot or device: they give counts, times in
// milliseconds and PadForge's own words. window.__boxClick holds the run's
// settings: limitMs, its time limit.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var PAGE = "Views/PadPage.xaml";
    var out = B.result(PAGE);
    var LIST = "List";                       // Pad_View_List, Strings.resx 396
    var SMOOTH = "0,0;0.5,0.2;1,1";
    var ARROW = String.fromCharCode(0x2190);
    var pad = null, undo = [], startHash = location.hash;
    var lastMove = 0, moves = [], added = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function q(sel) { return document.querySelector(sel); }
    function all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function now() { return M.byId(pad.$id); }
    function rowOf(target) {
        return list(now().Mappings).map(deref).filter(function (r) { return r && r.TargetSettingName === target; })[0] || null;
    }
    function chip(kind) { return q('.pm-chips-in .pm-chip[data-kind="' + kind + '"]'); }
    function popups() { return all(".pm-tip-popup"); }
    function rect(node) { return node.getBoundingClientRect(); }
    function near(a, b, tol) { return Math.abs(a - b) <= (tol || 1); }
    function ms(v) { return Math.round(v); }
    // A color as the page's sheet resolves a custom property.
    function resolved(prop, name) {
        var p = document.createElement("div");
        p.style.position = "fixed";
        p.style.left = "-50px";
        p.style[prop] = "var(--" + name + ")";
        document.body.appendChild(p);
        var v = getComputedStyle(p)[prop];
        p.remove();
        return v;
    }
    async function move(x, y) { await B.mouse("mouseMoved", x, y, 0); }

    // Times each popup the page adds, as it is added, with whether it
    // started its fade and how many moves the page had handled. WebKit's
    // clock counts whole milliseconds, so a move right after a popup can
    // carry the popup's own time, and only the count tells which came first.
    var watch = new MutationObserver(function (recs) {
        var t = performance.now();
        recs.forEach(function (r) {
            Array.prototype.forEach.call(r.addedNodes, function (n) {
                if (n.nodeType === 1 && n.classList.contains("pm-tip-popup")) added.push({ el: n, t: t, opening: n.classList.contains("opening"), moves: moves.length });
            });
        });
    });
    // When the page handled each move: the page's own listeners run in the
    // same dispatch, and its timers start there, which on a busy page is
    // well after the event's time stamp.
    function onMove(e) {
        if (!e.isTrusted) return;
        lastMove = performance.now();
        moves.push(lastMove);
    }
    // A move with no rest after it, to put two moves as close together as
    // the browser's input lets them come.
    function moveNow(x, y) {
        return new Promise(function (resolve, reject) {
            var timer = setTimeout(function () { window.removeEventListener("pointermove", on, true); reject(new Error("the page had no pointermove a second after a move")); }, 1000);
            function on(e) {
                if (!e.isTrusted) return;
                clearTimeout(timer);
                window.removeEventListener("pointermove", on, true);
                resolve();
            }
            window.addEventListener("pointermove", on, true);
            window.cdpMouse(JSON.stringify({ type: "mouseMoved", x: x, y: y, button: "none", buttons: 0, clickCount: 0, modifiers: 0 }));
        });
    }

    // The first tooltip opened after the count of added ones stood at
    // since, or after now.
    async function opens(what, ms0, since) {
        var n = since === undefined ? added.length : since;
        await B.waitFor(function () { return added.length > n; }, ms0 || 3000, "a tooltip to open " + what);
        return added[n];
    }

    // The tooltip's look and words against the box's rows for its chip.
    function checkTip(kind, what) {
        var box = q(".pm-tip-popup:not(.closing) .pm-tip");
        if (!box) throw new Error("no open tooltip " + what);
        var cs = getComputedStyle(box);
        if (cs.borderTopLeftRadius !== "4px" || cs.maxWidth !== "420px" || cs.paddingTop !== "8px" || cs.paddingLeft !== "8px")
            throw new Error("the tooltip's corners, width or padding differ " + what + ": " + cs.borderTopLeftRadius + " " + cs.maxWidth + " " + cs.paddingTop);
        // The box aligns the words to the line's start, and
        // the browser reports that as start.
        if (cs.fontSize !== "12px" || cs.lineHeight !== "16px" || cs.textAlign !== "start") throw new Error("the tooltip's face differs " + what + ": " + cs.fontSize + " " + cs.lineHeight + " " + cs.textAlign);
        if (cs.backgroundColor !== resolved("backgroundColor", "ToolTipBackground")) throw new Error("the tooltip's ground is not ToolTipBackground " + what);
        if (cs.borderTopColor !== resolved("borderTopColor", "ToolTipBorderBrush")) throw new Error("the tooltip's edge is not ToolTipBorderBrush " + what);
        if (cs.color !== resolved("color", "ToolTipForeground")) throw new Error("the tooltip's words are not ToolTipForeground " + what);
        // 0.135 reads back in Edge's 8 bits as 34 of 255, 0.133, and in
        // Firefox as it is.
        if (!/rgba\(32, 32, 32, 0\.13[35]\) 0px 5px 10px/.test(cs.boxShadow)) throw new Error("the tooltip's shadow differs " + what + ": " + cs.boxShadow);
        var pop = box.parentNode, pr = rect(pop), br = rect(box);
        if (!near(br.left - pr.left, 15, 0.5) || !near(br.top - pr.top, 15, 0.5) || !near(pr.right - br.right, 15, 0.5) || !near(pr.bottom - br.bottom, 15, 0.5))
            throw new Error("the popup does not keep 15 around the tooltip " + what);
        var mid = document.elementFromPoint(br.left + br.width / 2, br.top + br.height / 2);
        if (!mid || mid.closest(".pm-tip-popup")) throw new Error("the pointer does not go through the tooltip " + what);
        var title = box.querySelector(".pm-tip-title");
        var flame = title && title.querySelector("svg.flame");
        if (!flame || flame.classList.contains("lit")) throw new Error("the tooltip's head has no cold flame " + what);
        var word = chip(kind).textContent;
        if (title.textContent !== word || getComputedStyle(title).fontWeight !== "600") throw new Error("the tooltip's head is not the chip's word in SemiBold " + what);
        var rows = list(now()["Pipeline" + kind + "TipRows"]).map(deref).filter(Boolean);
        var lines = rows.filter(function (r) { return r.IsHeader !== true && r.IsTail !== true; });
        var heads = rows.length - lines.length;
        var outs = all(".pm-tip-popup:not(.closing) .pm-tip-out"), arrows = all(".pm-tip-popup:not(.closing) .pm-tip-arrow"), dets = all(".pm-tip-popup:not(.closing) .pm-tip-detail");
        if (outs.length !== lines.length || arrows.length !== lines.length || dets.length !== lines.length) throw new Error("the tooltip draws " + outs.length + " lines for the box's " + lines.length + " " + what);
        if (all(".pm-tip-popup:not(.closing) .pm-tip-head").length !== heads) throw new Error("the tooltip's headers differ from the box's " + what);
        lines.forEach(function (r, i) {
            if (outs[i].textContent !== (r.Output || "") || dets[i].textContent !== (r.Detail || "") || arrows[i].textContent !== ARROW)
                throw new Error("line " + (i + 1) + " differs from the box's row " + what);
        });
        var hot = resolved("color", "EmberHotBrush"), second = resolved("color", "TextFillColorSecondaryBrush"), third = resolved("color", "TextFillColorTertiaryBrush");
        outs.forEach(function (o) { if (getComputedStyle(o).color !== hot || getComputedStyle(o).fontWeight !== "600") throw new Error("an output is not SemiBold in EmberHot " + what); });
        dets.forEach(function (d) {
            var s = getComputedStyle(d);
            if (s.color !== second || s.maxWidth !== "300px" || s.textOverflow !== "ellipsis" || s.fontVariantNumeric !== "tabular-nums") throw new Error("a line's sources are not drawn as PadForge's " + what);
        });
        arrows.forEach(function (a) {
            var s = getComputedStyle(a);
            if (s.color !== third || s.marginLeft !== "8px" || s.marginRight !== "8px") throw new Error("an arrow is not 8 from each side in the tertiary " + what);
        });
        var x0 = arrows.length ? rect(arrows[0]).left : 0;
        arrows.forEach(function (a) { if (!near(rect(a).left, x0, 0.5)) throw new Error("the outputs do not share one width " + what); });
        return { box: br, lines: lines.length, heads: heads };
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline((window.__boxClick || {}).limitMs || 240000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        pad = list(root.Pads).map(deref).filter(function (p) { return p && p.PadIndex === 0; })[0] || null;
        if (!pad) throw new Error("the box lists no slot 1");
        var rx = rowOf("RightThumbAxisX"), ry = rowOf("RightThumbAxisY");
        if (!rx || !ry || rx.IsMapped !== true || ry.IsMapped !== true) throw new Error("slot 1 has no mapped rows for the right stick's axes");
        if (rx.IsInverted !== false || ry.IsInverted !== false) throw new Error("a right stick row's Invert is already on");
        var cx0 = now().LeftSensitivityCurveX, cy0 = now().LeftSensitivityCurveY;
        if (typeof cx0 !== "string" || typeof cy0 !== "string") throw new Error("the box sends no left stick curves");
        if (now().PipelineCurveActive === true || now().PipelineInvertActive === true) throw new Error("the Curve or Invert chip already shows");

        B.step("the list");
        location.hash = "#/pad/1";
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[0];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "the Buttons section");
        var listView = await B.waitFor(function () {
            return all(".pm-headrow .segment").filter(function (b) { return b.textContent === LIST; })[0];
        }, 10000, "the Mappings card's List");
        B.click(listView, "the Mappings card's List");

        B.step("the chips");
        undo.push(function () { M.set(M.byId(rx.$id), "IsInverted", false); });
        M.set(rx, "IsInverted", true);
        undo.push(function () { M.set(M.byId(ry.$id), "IsInverted", false); });
        M.set(ry, "IsInverted", true);
        undo.push(function () { M.set(now(), "LeftSensitivityCurveX", cx0); M.set(now(), "LeftSensitivityCurveY", cy0); });
        M.set(now(), "LeftSensitivityCurveX", SMOOTH);
        M.set(now(), "LeftSensitivityCurveY", SMOOTH);
        await B.waitFor(function () { return shown(chip("Invert")) && shown(chip("Curve")); }, 10000, "the Invert and Curve chips");
        if (chip("Invert").hasAttribute("title") || chip("Curve").hasAttribute("title")) throw new Error("a chip still carries the browser's tooltip");
        out.notes.push("chips shown: " + all(".pm-chips-in .pm-chip").length);

        watch.observe(document.body, { childList: true });
        window.addEventListener("pointermove", onMove, true);
        var inv = rect(chip("Invert")), cur = rect(chip("Curve"));
        var away = [inv.left + 4, inv.top - 6];
        await move(away[0], away[1]);
        if (popups().length) throw new Error("a tooltip is open before the pointer reaches a chip");

        // 1. The initial delay, the place and the look.
        B.step("the Invert chip's tooltip");
        var p1 = [inv.left + 10, inv.top + inv.height / 2];
        await move(p1[0], p1[1]);
        var t1 = lastMove;
        var a1 = await opens("on the Invert chip", 3000);
        var d1 = a1.t - t1;
        if (d1 < 995 || d1 > 1200) throw new Error("the Invert chip's tooltip opened " + ms(d1) + " after the pointer came");
        var c1 = checkTip("Invert", "on the Invert chip");
        if (!near(c1.box.left, p1[0]) || !near(c1.box.top, p1[1] + 22)) throw new Error("the tooltip is not under the pointer's box: " + ms(c1.box.left - p1[0]) + "," + ms(c1.box.top - p1[1]));
        out.notes.push("Invert: opened " + ms(d1) + " after the move, " + c1.lines + " lines, " + c1.heads + " headers, fade " + a1.opening);

        // 2. It stays while the pointer moves inside the hull toward it.
        var tipEl = a1.el, b1 = c1.box;
        var path = [[p1[0], p1[1] + 8], [p1[0] + 8, b1.top + 4], [b1.left + b1.width / 2, b1.top + b1.height / 2]];
        for (var i = 0; i < path.length; i++) {
            await move(path[i][0], path[i][1]);
            if (!tipEl.isConnected || tipEl.classList.contains("closing")) throw new Error("the tooltip closed as the pointer moved toward it, step " + (i + 1));
        }

        // 3. It closes once the pointer leaves the hull, and 4. another opens
        // at once in the 100 after.
        B.step("leaving the hull");
        var n4 = added.length;
        await moveNow(b1.right + 60, b1.top + b1.height / 2);
        await moveNow(p1[0], p1[1]);
        var t3 = moves[moves.length - 2], t4 = moves[moves.length - 1];
        await B.sleep(16);
        if (!tipEl.classList.contains("closing") && tipEl.isConnected) throw new Error("the tooltip did not close as the pointer left the hull");
        var gap4 = t4 - t3;
        if (gap4 > 95) throw new Error("the move back came " + ms(gap4) + " after the move out, past the 100 for a quick reopen");
        var a4 = await opens("back on the Invert chip", 1000, n4);
        var d4 = a4.t - t4;
        if (d4 > 30) throw new Error("the tooltip opened " + ms(d4) + " after the page took the move back, not at once");
        if (tipEl.isConnected) throw new Error("the closing tooltip stays as the next opens");
        out.notes.push("quick show: " + ms(d4) + " after the move back, which came " + ms(gap4) + " after the move out");

        // 5. The short delay: with the Curve chip's tooltip up, the pointer
        // onto the Invert chip inside its hull keeps it while it moves, and
        // Invert's opens 73 after the last move.
        B.step("the short delay");
        await move(away[0], away[1]);
        await B.sleep(300);
        var c5p = [cur.left + 8, cur.top + cur.height / 2];
        await move(c5p[0], c5p[1]);
        var t5 = lastMove;
        var a5 = await opens("on the Curve chip", 3000);
        if (a5.t - t5 < 995 || a5.t - t5 > 1200) throw new Error("the Curve chip's tooltip opened " + ms(a5.t - t5) + " after the pointer came");
        var c5 = checkTip("Curve", "on the Curve chip");
        out.notes.push("Curve: opened " + ms(a5.t - t5) + " after the move, " + c5.lines + " lines, " + c5.heads + " headers");
        var curveTip = a5.el, n5 = added.length, m5 = moves.length;
        inv = rect(chip("Invert"));
        for (var s = 2; s <= 6; s++) {
            await move(inv.left + s, inv.top + inv.height / 2);
            if (added.length === n5 && (!curveTip.isConnected || curveTip.classList.contains("closing")))
                throw new Error("the Curve chip's tooltip closed while the pointer moved on the Invert chip, step " + s);
        }
        await B.waitFor(function () { return added.length > n5; }, 1000, "the Invert chip's tooltip after the moves");
        var a5b = added[n5], held = moves.slice(m5, a5b.moves);
        if (!held.length) throw new Error("no move on the Invert chip came before its tooltip");
        var d5 = a5b.t - held[held.length - 1], gap = 0;
        for (var g = 1; g < held.length; g++) gap = Math.max(gap, held[g] - held[g - 1]);
        if (d5 < 72 || d5 > 300) throw new Error("the Invert chip's tooltip opened " + ms(d5) + " after the move before it, not 73");
        if (held.length > 1 && gap >= 73) throw new Error("the Invert chip's tooltip waited past a " + ms(gap) + " gap between moves");
        if (curveTip.isConnected) throw new Error("the Curve chip's tooltip stays as Invert's opens");
        out.notes.push("short delay: " + ms(d5) + " after the move before it, " + held.length + " moves held it, widest gap " + ms(gap));

        // 6. A press closes it, the fade ends in the popup's going, and no
        // tooltip comes back while the pointer stays on the chip.
        B.step("a press");
        var pressed = a5b.el, px = inv.left + 6, py = inv.top + inv.height / 2;
        await B.mouse("mousePressed", px, py, 2, 0, "right");
        if (pressed.isConnected && !pressed.classList.contains("closing")) throw new Error("a press did not close the tooltip");
        await B.mouse("mouseReleased", px, py, 0, 0, "right");
        await B.sleep(400);
        if (pressed.isConnected) throw new Error("the closed tooltip stays 400 after its fade began");
        var n6 = added.length;
        await move(px - 1, py);
        await B.sleep(1400);
        if (added.length !== n6) throw new Error("a tooltip came back with the pointer still on the chip");

        // 7. The rows change under an open tooltip: it shows the box's rows
        // in place, on the pointer's box it opened on.
        B.step("rows that change");
        await move(away[0], away[1]);
        await B.sleep(300);
        await move(p1[0], p1[1]);
        var a7 = await opens("on the Invert chip again", 3000);
        var b7 = checkTip("Invert", "before the rows change").box;
        var lx = rowOf("LeftThumbAxisX");
        if (!lx || lx.IsMapped !== true || lx.IsInverted !== false) throw new Error("slot 1 has no mapped left stick X row with Invert off");
        undo.push(function () { M.set(M.byId(lx.$id), "IsInverted", false); });
        M.set(lx, "IsInverted", true);
        await B.waitFor(function () { return all(".pm-tip-popup:not(.closing) .pm-tip-out").length === 3; }, 6000, "the open tooltip to show three lines");
        if (!a7.el.isConnected || a7.el.classList.contains("closing") || popups().length !== 1) throw new Error("the tooltip did not stay as its rows changed");
        var b7b = checkTip("Invert", "after the rows changed").box;
        if (!near(b7b.left, b7.left, 0.5) || !near(b7b.top, b7.top, 0.5)) throw new Error("the tooltip moved as its rows changed");
        M.set(M.byId(lx.$id), "IsInverted", false);
        await B.waitFor(function () { return all(".pm-tip-popup:not(.closing) .pm-tip-out").length === 2; }, 6000, "the open tooltip to show two lines again");

        // 8. The Invert chip's press (PipelineChip_Click, PadPage.xaml.cs
        // 2273-2318): the next row that owns Invert opens, in turn. The
        // right stick's group starts folded, and the pick opens it
        // (SyncPickedRowSelection, 1899-1915).
        B.step("the Invert chip's press");
        var labels = [rowOf("RightThumbAxisX").TargetLabel, rowOf("RightThumbAxisY").TargetLabel];
        function folded() { var b = q('.pm-band[data-cat="RightStick"]'); return b ? b.getAttribute("aria-expanded") === "false" : null; }
        if (folded() !== true) throw new Error("the right stick's group is not folded before the presses");
        for (var k = 0; k < 3; k++) {
            inv = rect(chip("Invert"));
            await B.mouse("mousePressed", inv.left + 6, inv.top + inv.height / 2, 1, 0, "left");
            await B.mouse("mouseReleased", inv.left + 6, inv.top + inv.height / 2, 0, 0, "left");
            var want = labels[k % 2];
            await B.waitFor(function () {
                var o = q(".pm-row.open");
                return o && o.textContent.indexOf(want) >= 0;
            }, 5000, "the row Invert press " + (k + 1) + " opens");
        }
        if (folded() !== false) throw new Error("the right stick's group did not open");
        if (popups().filter(function (n) { return !n.classList.contains("closing"); }).length) throw new Error("a tooltip is open after the presses");

        // 9. The Curve chip's press: the rows whose target's curve is not
        // linear (IsCurvePipelineRow, PadViewModel.cs 2422-2427) are the
        // left stick's two, which now carry Smooth, and each press opens
        // the next in the list's order. The left stick's group starts
        // folded, and the first press opens it.
        B.step("the Curve chip's press");
        var curveRows = list(now().Mappings).filter(function (m) {
            return m && (m.TargetSettingName === "LeftThumbAxisX" || m.TargetSettingName === "LeftThumbAxisY");
        }).map(function (m) { return m.TargetLabel; });
        if (curveRows.length !== 2) throw new Error(curveRows.length + " rows carry the left stick's axes, not 2");
        function leftFolded() { var b = q('.pm-band[data-cat="LeftStick"]'); return b ? b.getAttribute("aria-expanded") === "false" : null; }
        if (leftFolded() !== true) throw new Error("the left stick's group is not folded before the Curve presses");
        for (var c = 0; c < 3; c++) {
            cur = rect(chip("Curve"));
            await B.mouse("mousePressed", cur.left + 6, cur.top + cur.height / 2, 1, 0, "left");
            await B.mouse("mouseReleased", cur.left + 6, cur.top + cur.height / 2, 0, 0, "left");
            var wantC = curveRows[c % 2];
            await B.waitFor(function () {
                var o = q(".pm-row.open");
                return o && o.textContent.indexOf(wantC) >= 0;
            }, 5000, "the row Curve press " + (c + 1) + " opens");
        }
        if (leftFolded() !== false) throw new Error("the left stick's group did not open");
        out.records.push({ file: PAGE, line: 3324, check: "The Curve chip shows while a row's target carries a curve that is not linear, here the left stick's Smooth. Each press opens " +
            "the next row that owns Curve in the list's order, back to the first after the last, and the first opens the left stick's folded group" });

        out.records.push({ file: PAGE, line: 3425, check: "The Invert chip shows while a mapped row's Invert is on, with no browser tooltip. Its tooltip opens 1000 after the pointer comes onto it, " +
            "under the pointer's box, 22 under the pointer: WPF-UI's ToolTip with corners of 4, 8 inside, the shadow, 15 around it and ToolTipBackground, ToolTipBorderBrush and " +
            "ToolTipForeground, the cold flame and the chip's word over one line for each of the box's rows, the output SemiBold in EmberHot, the arrow 8 from each side and the " +
            "sources in the secondary color at most 300 wide, the outputs sharing one width, and the pointer going through it. It stays while the pointer moves inside the hull " +
            "toward it, closes as the pointer leaves the hull, opens again at once within the 100 after, opens 73 after the last move from the Curve chip's tooltip inside that " +
            "one's hull, closes at a press, comes back no more while the pointer stays on the chip, and shows the box's rows in place when they change. Each press opens the next " +
            "row that owns Invert, and the first opens the right stick's folded group. No controller was attached, so the lit flame did not show, and no device header or tail could show with one device and 22 rows" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            window.removeEventListener("pointermove", onMove, true);
            watch.disconnect();
            try { await move(5, 5); } catch (e3) { }
            for (var u = undo.length - 1; u >= 0; u--) undo[u]();
            if (pad) {
                await B.waitFor(function () {
                    var n = now();
                    return n.PipelineInvertActive !== true && n.PipelineCurveActive !== true;
                }, 10000, "the chips to go after the clean-up");
                var f = await B.fresh();
                var fp = f.obj(pad.$id), fx = f.obj(rowOf("RightThumbAxisX").$id), fy = f.obj(rowOf("RightThumbAxisY").$id), fl = f.obj(rowOf("LeftThumbAxisX").$id);
                var back = !!fp && fp.LeftSensitivityCurveX === cx0 && fp.LeftSensitivityCurveY === cy0 && fx.IsInverted === false && fy.IsInverted === false && fl.IsInverted === false;
                out.notes.push("clean-up: a fresh connection reads the curves and the three rows as they were: " + back);
                if (!back) throw new Error("a fresh connection does not read the slot as it was");
            }
            location.hash = startHash;
        } catch (e2) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e2 && e2.message || e2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
