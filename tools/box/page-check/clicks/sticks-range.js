// Clicks the left trigger's Range row in Sticks & Triggers
// (pages/pad-sticks.js triggerRange and triggerFirstRows, PadPage.xaml
// 6291-6307) on a box. The row is one RangeSlider from 0 to 100 that fills
// the row, its lower end bound to the trigger's DeadZone and its upper end
// to MaxRange (6293-6297), the two ends read beside it as
// "{DeadZone:0} to {MaxRange:0}%" (6298-6305), and a reset (6306) that sets
// 0 and 100 (TriggerConfigItem.cs 148). The slider is the pad kit's
// rangeSlider, which Adaptive Triggers' Range uses as well.
//
// The run makes slot 1 as Add a Controller's Xbox tile does when the box
// lists no slot (MainWindow.xaml.cs 6264-6281 at bb59658c8), with the page as the
// focused window (focusPage), opens Sticks & Triggers and checks, each
// write read on a fresh connection:
// - The thumbs are named Range and "Range, to": PadForge names the slider
//   by its row's label (AccessibleNames.cs 344-379), and the upper thumb
//   adds the word between the ends (RangeSlider.cs 301-306).
// - The row's reset sets DeadZone 0 and MaxRange 100.
// - The lower thumb's Right, Page Up and Home write 1, 11 and 0, and the
//   upper thumb's Left, Page Down and End write 99, 89 and 100 (Nudged,
//   181-191), the ends beside the slider following.
// - The upper thumb's Home takes it down to the lower end, 0, which
//   MaxRange holds as 1 (TriggerConfigItem.cs 72-76). WPF reads a source
//   again after it updates it (wpf BindingExpressionBase.cs 1298-1330), so
//   the slider shows 1. The upper thumb then lies over the lower, as the
//   template draws it after (Generic.xaml 89-96), and the lower thumb's
//   End, reached by the keyboard, stops at 1.
// - A press focuses a thumb with no ring and writes nothing (wpf Thumb.cs
//   214-246, KeyboardNavigation.cs 832-899), and a drag moves the lower
//   thumb by the pointer's distance over the track's usable width
//   (RangeSlider.cs 204-227).
// The slot is deleted at the end, whatever happened before. Run it on
// a board with the settings copied first and put back after. The notes
// name no slot or device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var PAGE = "Views/PadPage.xaml";
    var out = B.result(PAGE);
    // PadForge's words (Strings.resx): Pad_Range 3684, Common_To 6123 and
    // Pad_ResetRange 3730.
    var RANGE = "Range", TO = "to", RESET = "Reset Range";
    var pad = null, made = false, focused = false, itemId = null, startHash = location.hash;
    var writes = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(check) { out.records.push({ line: 6291, check: check }); }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function padOf(root) {
        return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null;
    }
    function item() { return M.byId(itemId); }
    // StringFormat {0:0} on a number of one decimal at or over 0, a half
    // going away from zero.
    function whole(v) { return String(Math.round(v)); }

    // The row's parts.
    function row() {
        var card = document.querySelector("#pad-section-host .trigger-card");
        var r = card && card.querySelector(".first-rows > .setting-row");
        if (!r) throw new Error("no Range row on the first trigger card");
        var slider = r.querySelector(".range-slider");
        var thumbs = slider ? slider.querySelectorAll(".range-thumb") : [];
        if (!slider || thumbs.length !== 2) throw new Error("the Range row has no slider with two thumbs");
        return {
            row: r, slider: slider, thumbs: thumbs,
            label: r.querySelector(".dz-label"),
            ends: r.querySelector(".range-ends"),
            reset: r.querySelector('button[data-ui="ResetButton"]')
        };
    }

    // DeadZone and MaxRange hold want on the page's model, the slider and
    // the ends beside it show them, and a fresh connection reads them.
    async function holds(dz, mr, what) {
        var p;
        try {
            await B.waitFor(function () {
                var i = item();
                if (!i || i.DeadZone !== dz || i.MaxRange !== mr) return false;
                p = row();
                return p.thumbs[0].getAttribute("aria-valuenow") === String(dz)
                    && p.thumbs[1].getAttribute("aria-valuenow") === String(mr)
                    && p.ends.textContent === whole(dz) + " " + TO + " " + whole(mr) + "%";
            }, 6000, what);
        } catch (e) {
            var i = item();
            p = p || row();
            throw new Error(String(e && e.message || e) + ": the model reads " + (i && i.DeadZone) + "," + (i && i.MaxRange)
                + ", the thumbs " + p.thumbs[0].getAttribute("aria-valuenow") + "," + p.thumbs[1].getAttribute("aria-valuenow")
                + ", the ends " + JSON.stringify(p.ends.textContent));
        }
        var f = await B.fresh(), o = f.obj(itemId);
        if (!o || o.DeadZone !== dz || o.MaxRange !== mr)
            throw new Error(what + ": a fresh connection reads " + (o && o.DeadZone) + "," + (o && o.MaxRange));
        writes.push(dz + "-" + mr);
    }

    async function key(thumb, k, what) {
        await B.press(thumb, k, what);
    }

    // A key on a thumb the other lies over. The keyboard reaches it by Tab
    // all the same, so it takes the focus and the key as B.press gives
    // them, with no check of what the pointer reaches.
    async function keyUnder(thumb, k, what) {
        thumb.focus();
        if (document.activeElement !== thumb) throw new Error(what + " did not take the focus");
        var o = { key: k, code: k, bubbles: true, cancelable: true, composed: true };
        thumb.dispatchEvent(new KeyboardEvent("keydown", o));
        thumb.dispatchEvent(new KeyboardEvent("keyup", o));
        await B.sleep(0);
    }

    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline((window.__boxClick || {}).limitMs || 300000);
        var root = await B.waitFor(function () { return M.root(); }, 20000, "the graph");
        if (padOf(root) || list(root.Pads).length) throw new Error("the box lists a slot: the run changes a trigger's range, so it runs only on a slot it makes");
        B.step("slot 1");
        M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
        pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1 on the graph");
        made = true;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/1";
        var strip = await B.waitFor(function () {
            var b = document.querySelectorAll(".section-strip-button")[1];
            return shown(b) && b.getBoundingClientRect().width > 0 && b;
        }, 15000, "the section strip");
        B.click(strip, "Sticks & Triggers");
        var first = await B.waitFor(function () {
            var p = M.byId(pad.$id);
            return p && deref(list(p.TriggerConfigs)[0]);
        }, 8000, "the slot's first trigger");
        itemId = first.$id;
        if (typeof first.DeadZone !== "number" || typeof first.MaxRange !== "number")
            throw new Error("the box sends the first trigger with no DeadZone or MaxRange");
        var p = await B.waitFor(function () {
            try { var q = row(); return shown(q.slider) && q.slider.getBoundingClientRect().width > 0 && q; } catch (e) { return false; }
        }, 10000, "the left trigger's Range row");

        // The row: its label, the slider, its thumbs' names and the ends.
        B.step("the row");
        if (!p.label || p.label.textContent !== RANGE) throw new Error("the row's label reads " + JSON.stringify(p.label && p.label.textContent));
        if (p.thumbs[0].getAttribute("aria-label") !== RANGE || p.thumbs[1].getAttribute("aria-label") !== RANGE + ", " + TO)
            throw new Error("the thumbs are named " + p.thumbs[0].getAttribute("aria-label") + " and " + p.thumbs[1].getAttribute("aria-label"));
        if (!p.slider.hasAttribute("data-fills")) throw new Error("the slider does not fill the row");
        if (!p.reset) throw new Error("the row has no reset");
        if (p.reset.title !== RESET) throw new Error("the reset's tooltip reads " + JSON.stringify(p.reset.title));
        await holds(first.DeadZone, first.MaxRange, "the slot's first range");
        out.notes.push("the trigger started at " + first.DeadZone + " to " + first.MaxRange);
        rec("the left trigger's Range row (6291-6307): its label, one slider that fills the row, its thumbs named Range and \"Range, to\" "
            + "(AccessibleNames.cs 344-379, RangeSlider.cs 301-306), reading DeadZone and MaxRange, the ends beside it as \"{0:0} to {0:0}%\" "
            + "(6298-6305), and its reset's tooltip Reset Range");

        // The reset (PadPage.xaml 6306).
        B.step("the reset");
        B.click(p.reset, "the Range row's reset");
        await holds(0, 100, "the reset");

        // The keys (Nudged, RangeSlider.cs 181-191).
        B.step("the keys");
        p = row();
        await key(p.thumbs[0], "ArrowRight", "the lower thumb");
        await holds(1, 100, "the lower thumb's Right");
        await key(p.thumbs[0], "PageUp", "the lower thumb");
        await holds(11, 100, "the lower thumb's Page Up");
        await key(p.thumbs[0], "Home", "the lower thumb");
        await holds(0, 100, "the lower thumb's Home");
        await key(p.thumbs[1], "ArrowLeft", "the upper thumb");
        await holds(0, 99, "the upper thumb's Left");
        await key(p.thumbs[1], "PageDown", "the upper thumb");
        await holds(0, 89, "the upper thumb's Page Down");
        await key(p.thumbs[1], "End", "the upper thumb");
        await holds(0, 100, "the upper thumb's End");
        rec("the lower thumb's Right, Page Up and Home write DeadZone 1, 11 and 0, and the upper thumb's Left, Page Down and End write "
            + "MaxRange 99, 89 and 100 (Nudged, RangeSlider.cs 181-191), each read on a fresh connection, with the ends beside the slider following");

        // The upper end at the lower one, which MaxRange holds as 1.
        B.step("the upper end at 0");
        await key(p.thumbs[1], "Home", "the upper thumb");
        await holds(0, 1, "the upper thumb's Home");
        // The upper thumb lies over the lower, as the template draws it
        // after (Generic.xaml 89-96).
        var lr = p.thumbs[0].getBoundingClientRect();
        var over = document.elementFromPoint(lr.left + lr.width / 2, lr.top + lr.height / 2);
        if (!over || over.closest(".range-thumb") !== p.thumbs[1]) throw new Error("with both ends at the left, the thumb on top is not the upper one");
        await keyUnder(p.thumbs[0], "End", "the lower thumb");
        await holds(1, 1, "the lower thumb's End under an upper end of 1");
        await keyUnder(p.thumbs[0], "Home", "the lower thumb");
        await holds(0, 1, "the lower thumb back at 0");
        await key(p.thumbs[1], "End", "the upper thumb");
        await holds(0, 100, "the upper thumb back at 100");
        rec("the upper thumb's Home takes it to the lower end, 0, which MaxRange holds as 1 (TriggerConfigItem.cs 72-76), and the slider shows 1, "
            + "as WPF reads a source again after it updates it (BindingExpressionBase.cs 1298-1330). The upper thumb then lies over the lower, "
            + "as the template draws it after (Generic.xaml 89-96), and the lower thumb's End stops at 1");

        // A press, then a drag (RangeSlider.cs 204-227).
        B.step("a press and a drag");
        p = row();
        p.thumbs[1].focus();
        await realClick(p.thumbs[0], "the lower thumb");
        await B.waitFor(function () { return document.activeElement === p.thumbs[0]; }, 2000, "the lower thumb focused by a press");
        if (!p.thumbs[0].matches(":focus")) throw new Error("the lower thumb, focused by a press, does not match :focus");
        var ring = getComputedStyle(p.thumbs[0], "::after").content;
        if (p.thumbs[0].matches(":focus-visible") || (ring && ring !== "none")) throw new Error("a press rings the lower thumb");
        await B.sleep(600);
        await holds(0, 100, "a press that moves nothing");
        var usable = p.slider.clientWidth - 20;
        if (!(usable > 100)) throw new Error("the slider's usable width is " + usable);
        var tr = p.thumbs[0].getBoundingClientRect();
        var x0 = Math.round(tr.left + tr.width / 2), y0 = Math.round(tr.top + tr.height / 2);
        var x1 = x0 + Math.round(usable * 0.237);
        var want = Math.round((x1 - x0) / usable * 100 * 10) / 10;
        // The pointer leaves the thumb first, so the drag's first move is
        // one the browser reports.
        await B.mouse("mouseMoved", x0 + 40, y0 + 40, 0);
        await B.mouseDrag([[x0, y0], [x1, y0]]);
        await B.waitFor(function () { var i = item(); return i && i.DeadZone !== 0; }, 6000, "the drag's write");
        var got = item().DeadZone;
        if (Math.abs(got - want) > 0.1 + 1e-9) throw new Error("a drag of " + (x1 - x0) + " over " + usable + " wrote " + got + " for " + want);
        await holds(got, 100, "the drag");
        // The slider fills the row beside the ends' words, so it narrows as
        // they grow, and the thumb stands at its value's share of the
        // width it has now (UpdateVisuals, RangeSlider.cs 229-257). The
        // browser tells the slider of its new width with the next picture.
        var nowUsable, at;
        for (var until = Date.now() + 2000; ; await B.sleep(20)) {
            nowUsable = p.slider.clientWidth - 20;
            at = p.thumbs[0].offsetLeft;
            if (Math.abs(at - got / 100 * nowUsable) <= 1) break;
            if (Date.now() > until) throw new Error("the lower thumb stands at " + at + " of " + nowUsable + " for " + got);
        }
        out.notes.push("the pressed thumb matches :focus, and its ring's content is " + ring + ". A drag of " + (x1 - x0)
            + " over " + usable + " wrote " + got + " for " + want + ", the thumb at " + at + " of " + nowUsable + " after");
        rec("a press focuses a thumb (it matches :focus) with no ring and writes nothing (Thumb.cs 214-246), and a drag moves the lower thumb "
            + "by the pointer's distance over the track's usable width, the row's width less a thumb's (RangeSlider.cs 204-227)");

        B.click(row().reset, "the Range row's reset");
        await holds(0, 100, "the reset after the drag");
        rec("the row's reset (6306) sets DeadZone 0 and MaxRange 100 (TriggerConfigItem.cs 148), from the slot's first range and after a drag, "
            + "read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (writes.length) out.notes.push("ranges held in order: " + writes.join(", "));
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
