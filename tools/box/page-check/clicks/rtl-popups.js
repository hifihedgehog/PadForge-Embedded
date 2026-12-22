// Reads the side each of the page's placed popups opens on under a
// right-to-left language. WPF takes a placed popup's target
// corners through the target's mirrored transform and swaps the content's
// where the two lines run differently (wpf Popup.cs 2345-2358 and
// 2389-2396 at 3cff265), so there a popup lines up on its target's right
// edge. Run it on a box whose language reads right to left, with a slot
// listed. The box keeps its settings: each popup the run opens is closed
// by Escape, the stand-ins it makes are removed, and the combo box's width
// and the group Settings showed are put back.
// - placePopup (pages/pad-kit.js) under an element, at a point and under
//   the pointer's box, as the chips' tooltips use it: the content's right
//   on the element's right, on the point and on the box's left. With both
//   stand-ins set left to right, the content's left on the element's left.
// - A context menu opened at a point: its content's right on the point.
// - A Settings combo box's list, the box narrowed for the run so the list
//   is the wider: the list's right on the box's right.
// - The sidebar entry's type bar: its right 10 left of the entry's left.
// - The profile switcher: its right 10 inside the pill's right.
// The notes give sides and numbers only.
(async function () {
    "use strict";
    var B = window.BoxClick, K = window.BoxPadKit;
    var M = window.padforge && window.padforge.model;
    var out = B.result("MainWindow.xaml"), made = [], fails = [], narrowed = null, group = null, start = location.hash;

    function settings() { var r = M && M.root(); return r && r.Main && r.Main.Settings; }

    function near(a, b) { return Math.abs(a - b) <= 1.5; }
    function stand(css) {
        var d = document.createElement("div");
        d.style.cssText = "position:fixed;" + css;
        document.body.appendChild(d);
        made.push(d);
        return d;
    }
    function side(what, ok, got, want) {
        out.notes.push(what + ": " + (ok ? "on WPF's side" : "off") + ", " + Math.round(got) + " for " + Math.round(want));
        if (!ok) fails.push(what);
    }
    async function settle(el) {
        await B.waitFor(function () { return el.getAnimations({ subtree: true }).length === 0; }, 3000, "the popup's opening");
    }
    async function escape(el) {
        var o = { key: "Escape", code: "Escape", bubbles: true, cancelable: true, composed: true };
        el.dispatchEvent(new KeyboardEvent("keydown", o));
        el.dispatchEvent(new KeyboardEvent("keyup", o));
        await B.sleep(400);
    }

    try {
        if (!B || !K) throw new Error("the kit or the pad kit is missing");
        B.deadline(120000);
        await B.waitFor(function () { return document.documentElement.dir === "rtl"; }, 20000, "the page to read right to left");

        B.step("placePopup");
        var tgt = stand("left:300px;top:200px;width:120px;height:30px");
        var pop = stand("left:0;top:0;width:200px;height:100px");
        var tr = tgt.getBoundingClientRect(), pr;
        K.placePopup(pop, tgt, "bottom", null, 30);
        pr = pop.getBoundingClientRect();
        side("under an element", near(pr.right - 30, tr.right) && near(pr.top + 30, tr.bottom), pr.right - 30, tr.right);
        K.placePopup(pop, tgt, "point", { x: 500, y: 300 }, 30);
        pr = pop.getBoundingClientRect();
        side("at a point", near(pr.right - 30, 500) && near(pr.top + 30, 300), pr.right - 30, 500);
        var box = { left: 450, right: 450, top: 250, bottom: 272, width: 0, height: 22 };
        K.placePopup(pop, { getBoundingClientRect: function () { return box; } }, "bottom", null, 30);
        pr = pop.getBoundingClientRect();
        side("under the pointer's box", near(pr.right - 30, 450) && near(pr.top + 30, 272), pr.right - 30, 450);
        tgt.style.direction = "ltr";
        pop.style.direction = "ltr";
        K.placePopup(pop, tgt, "bottom", null, 30);
        pr = pop.getBoundingClientRect();
        side("under an element, both left to right", near(pr.left + 30, tr.left), pr.left + 30, tr.left);

        B.step("a context menu");
        var btn = stand("left:600px;top:120px;width:40px;height:30px");
        var menu = K.contextMenu(btn, [{ words: "1", enabled: true }, { words: "2", enabled: true }], { x: 520, y: 320 });
        var mp = await B.waitFor(function () { return document.querySelector(".kit-menu-popup"); }, 3000, "the menu");
        await settle(mp);
        var mr = mp.getBoundingClientRect();
        side("a context menu at a point", near(mr.right - 30, 520) && near(mr.top + 30, 320), mr.right - 30, 520);
        if (menu && typeof menu.close === "function") menu.close();
        else await escape(document.activeElement || document.body);
        await B.waitFor(function () { return !document.querySelector(".kit-menu-popup"); }, 3000, "the menu to close");
        made.forEach(function (d) { d.remove(); });
        made = [];

        B.step("a combo box's list");
        location.hash = "#/settings";
        // Data and Privacy has no combo box, so General is shown for this.
        var held = await B.waitFor(settings, 10000, "Main.Settings");
        group = held.SelectedSettingsGroup;
        if (group && group !== "General") {
            M.set(held, "SelectedSettingsGroup", "General");
            await B.waitFor(function () { return settings().SelectedSettingsGroup === "General"; }, 5000, "the General group");
        }
        // The box that stands farthest right, so its list has room to its
        // left. The list moves back onto the view with the margin of 30
        // WPF-UI gives it, from the right edge or else the left
        // (controls.js, placeList).
        var sel = await B.waitFor(function () {
            var all = document.querySelectorAll("#page-settings select"), best = null, bestRight = -1;
            for (var i = 0; i < all.length; i++) {
                var api = all[i].boxCombo, r0 = api && api.box && api.box.getBoundingClientRect();
                if (r0 && !all[i].disabled && r0.width > 0 && r0.right > bestRight) { best = all[i]; bestRight = r0.right; }
            }
            return best;
        }, 10000, "a combo box on Settings");
        var cb = sel.boxCombo.box;
        narrowed = { el: cb, width: cb.style.width };
        cb.style.width = "60px";
        cb.scrollIntoView({ block: "center" });
        await B.openList(cb, "the combo box");
        var lp = await B.listAtRest("the combo box");
        var lr = lp.getBoundingClientRect(), br = cb.getBoundingClientRect();
        var vw = document.documentElement.clientWidth, edge = br.right > vw - 30 || br.right - lr.width < 30;
        var wantRight = br.right > vw - 30 ? vw - 30 : edge ? 30 + lr.width : br.right;
        out.notes.push("the list is " + Math.round(lr.width) + " wide under a box " + Math.round(br.width) + " wide, moved in at the edge " + edge);
        side("a combo box's list", near(lr.right, wantRight) && lr.width > br.width + 2, lr.right, wantRight);
        await escape(document.activeElement || cb);
        if (document.querySelector(".ui-combo-popup:not(.closing)")) B.click(cb, "the combo box");
        await B.waitFor(function () { return !document.querySelector(".ui-combo-popup:not(.closing)"); }, 3000, "the list to close");
        cb.style.width = narrowed.width;
        narrowed = null;

        B.step("the type bar");
        var chip = document.querySelector(".slot-entry .type-chip");
        if (!chip) fails.push("no slot listed for the type bar");
        else {
            var entry = chip.closest(".slot-entry");
            chip.click();
            var bar = await B.waitFor(function () { var b = document.querySelector(".type-bar"); return b && !b.hidden ? b : null; }, 3000, "the type bar");
            await settle(bar);
            var er = entry.getBoundingClientRect(), tb = bar.getBoundingClientRect();
            side("the type bar", near(tb.right, er.left - 10) && near(tb.top, er.top + 10), tb.right, er.left - 10);
            await escape(bar);
            await B.waitFor(function () { var b = document.querySelector(".type-bar"); return !b || b.hidden; }, 3000, "the type bar to close");
        }

        B.step("the profile switcher");
        var pill = document.getElementById("tb-profile");
        if (!pill || pill.getBoundingClientRect().width < 1) fails.push("no profile pill shows");
        else {
            pill.click();
            var sw = await B.waitFor(function () { return document.querySelector(".pf-switcher"); }, 3000, "the switcher");
            await settle(sw);
            var swr = sw.getBoundingClientRect(), pl = pill.getBoundingClientRect();
            var want = Math.min(document.documentElement.clientWidth - 10, Math.max(pl.right - 10, 10 + swr.width));
            side("the profile switcher", near(swr.right, want) && near(swr.top, pl.bottom + 10), swr.right, want);
            await escape(sw);
            await B.waitFor(function () { return !document.querySelector(".pf-switcher"); }, 3000, "the switcher to close");
        }

        if (fails.length) throw new Error("off: " + fails.join(", "));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        made.forEach(function (d) { d.remove(); });
        if (narrowed) narrowed.el.style.width = narrowed.width;
        if (group && settings() && settings().SelectedSettingsGroup !== group) M.set(settings(), "SelectedSettingsGroup", group);
        location.hash = start;
    }
    return out;
})()
