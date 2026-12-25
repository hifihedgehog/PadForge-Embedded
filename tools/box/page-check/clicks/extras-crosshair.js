// Checks the Crosshair's tile and page (Views/ExtrasPage.xaml, CrosshairTile
// and CrosshairPage) through the page, on a box with one crosshair, off, at
// its defaults. The settings need no display, so any box will do.
//
// - The tile under On Screen: its words and its switch. Its face opens the
//   page, which tells the box that it is open.
// - Add Crosshair adds a second crosshair's card, and Remove, shown while
//   there are several, takes it away.
// - The card: the switch, the offset, and the rows each style has. A cross's
//   numbers typed and slid, the color by RRGGBB and by the picker, the
//   outline, whose width and color rest without it, and the resets.
// - The preview, which PadForge's own view draws, follows every change.
// - A picture from this computer, a PNG and an icon, at its own size, with
//   its proportions kept and let go.
// - Reset All.
//
// The script puts the crosshair back. The pictures it picks stay with the
// box, as a person's do.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    // PadForge's words (Strings.resx).
    var W = {
        on: "On", off: "Off", group: "On Screen", name: "Crosshair", line: "Your own crosshair over a game.", add: "Add Crosshair",
        remove: "Remove", resetAll: "Reset All", show: "Show Crosshair", preview: "Preview", style: "Style", display: "Display",
        offset: "Offset From Center", length: "Arm Length", radius: "Radius", sides: "Sides", thickness: "Thickness", gap: "Gap",
        dot: "Center Dot", tee: "T Shape", size: "Size", picture: "Picture", keep: "Keep Proportions", color: "Color", opacity: "Opacity",
        outline: "Outline", outlineWidth: "Outline Width", outlineColor: "Outline Color", rotation: "Rotation", smooth: "Smooth Edges",
        none: "No picture chosen", ownSize: "Picture\u2019s Own Size", browse: "Browse\u2026", noPicture: "No picture to show"
    };
    var OWN = "This device\u2019s own display";
    // The rows of each style, in PadForge's order.
    var DRAWN = [W.color, W.opacity, W.outline, W.outlineWidth, W.outlineColor, W.rotation, W.smooth];
    var HEAD = [W.show, W.preview, W.style, W.display, W.offset];
    var ROWS = [
        HEAD.concat([W.length, W.thickness, W.gap, W.dot, W.tee], DRAWN),
        HEAD.concat([W.radius, W.sides, W.thickness, W.dot], DRAWN),
        HEAD.concat([W.size], DRAWN),
        HEAD.concat([W.picture, W.size, W.keep, W.opacity, W.rotation, W.smooth])
    ];
    var ownClick = HTMLInputElement.prototype.click, asked = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var x = M.root(); return x && x.Live && x.Live.Engine; }
    function all() { return (e() && e().Crosshairs) || []; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="Crosshair"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="Crosshair"]'); }
    function cards() { return qa(".ex-os-cards > .ex-extra-card", page()); }
    function rows(c) { return qa(".setting-row", c).filter(shows); }
    function rowOf(words, c) { return rows(c).filter(function (x) { return q(".ex-label", x).textContent === words; })[0]; }
    function box(words, c, n) { return qa("input.dz-value-edit", rowOf(words, c))[n || 0]; }
    function resetOf(words, c) { return q('button[data-setting-label="' + words + '"]', rowOf(words, c)); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function holds(item, want, what) {
        for (var tries = 0; ; tries++) {
            var f = await B.fresh();
            var wrong = Object.keys(want).filter(function (p) { return f.get(item.$id, p) !== want[p]; });
            if (!wrong.length) return;
            if (tries === 5) throw new Error(what + ": the box holds " + wrong.map(function (p) { return p + " " + f.get(item.$id, p); }).join(", "));
            await B.sleep(300);
        }
    }
    // The preview's picture as pixels, 174 by 110.
    async function pixels(item) {
        var i = new Image();
        i.src = str(item.Look);
        await i.decode();
        var c = document.createElement("canvas");
        c.width = 174;
        c.height = 110;
        var g = c.getContext("2d");
        g.drawImage(i, 0, 0, 174, 110);
        var px = g.getImageData(0, 0, 174, 110).data;
        return function (x, y) { var at = 4 * (y * 174 + x); return [px[at], px[at + 1], px[at + 2], px[at + 3]]; };
    }
    function near(p, want) { return p.every(function (v, i) { return Math.abs(v - want[i]) <= 12; }); }
    // Waits for the preview to show a color at a place, which is counted from
    // the middle.
    async function previews(item, x, y, want, what) {
        var end = Date.now() + 8000, got = null;
        do {
            got = (await pixels(item))(87 + x, 55 + y);
            if (near(got, want)) return;
            await B.sleep(100);
        } while (Date.now() < end);
        throw new Error(what + ": the preview has " + got.join(",") + " at " + x + "," + y);
    }
    function pick(blob, name) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            var input = this, dt = new DataTransfer();
            dt.items.add(new File([blob], name));
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }

    try {
        check(B && M, "the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile() && all().length > 0; }, 20000, "the box's Dashboard, the tile and a crosshair");
        check(all().length === 1 && all()[0].Enabled === false, "the run starts with one crosshair, off");
        var one = all()[0];

        B.step("the tile");
        var t = tile();
        check(t.closest(".ex-tiles").previousElementSibling.textContent === W.group, "the tile is not under On Screen");
        check(q(".ex-tile-title", t).textContent === W.name && q(".ex-tile-line", t).textContent === W.line, "the tile's words differ");
        for (var on = 1; on >= 0; on--) {
            await realClick(q('input[aria-label="' + W.name + '"]', t).closest("label"), "the tile's switch");
            await B.waitFor(function () { return one.Enabled === !!on && q(".ex-state", t).textContent === (on ? W.on : W.off); }, 8000, "the tile's switch");
        }
        out.records.push({ line: 502, check: "the tile under On Screen shows its words, and its switch pressed with the mouse turns the crosshairs on and off" });

        B.step("the page");
        asked = B.asks(["OverlayPageOpen"]);
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && cards().length === 1 && asked.got.length > 0; }, 5000, "the page with one card");
        check(asked.got[0].arg.key === "Crosshair" && asked.got[0].arg.open === true, "the page said something else as it opened");
        asked.stop();
        asked = null;
        var c1 = cards()[0];
        check(q(".ex-card-title", c1).textContent === str(one.Title) && q(".ex-os-status", c1).textContent === str(one.Status), "the card's head differs from the box's");
        await realClick(qa(".ex-page-head button", page()).filter(function (b) { return b.textContent === W.add; })[0], W.add);
        await B.waitFor(function () { return all().length === 2 && cards().length === 2; }, 8000, "a second crosshair's card");
        check(cards()[0] === c1, "the first card was made anew");
        var remove = qa(".ex-os-actions button", cards()[1])[0];
        check(shows(remove) && remove.textContent === W.remove, "Remove does not show with several crosshairs");
        await realClick(remove, W.remove);
        await B.waitFor(function () { return all().length === 1 && cards().length === 1 && !shows(qa(".ex-os-actions button", c1)[0]); }, 8000, "the second crosshair to go");
        out.records.push({ line: 2560, check: "Add Crosshair brings a second crosshair's card, and Remove, shown while there are several, takes it away" });

        B.step("the styles");
        check(q(".ex-os-shows", rowOf(W.display, c1)).textContent === OWN, "the display's row reads something else");
        var select = q("select", rowOf(W.style, c1));
        // The box sends a style's rows one after the other.
        function rowsNow() { return rows(c1).map(function (x) { return q(".ex-label", x).textContent; }).join("|"); }
        async function styled(s) {
            try { await B.waitFor(function () { return one.StyleIndex === s && rowsNow() === ROWS[s].join("|"); }, 8000, "the rows"); }
            catch (e) { throw new Error("the style is " + one.StyleIndex + " and not " + s + ", or its rows are wrong: " + rowsNow()); }
        }
        for (var s = 0; s < 4; s++) {
            if (s > 0) {
                select.value = String(s);
                select.dispatchEvent(new Event("change", { bubbles: true }));
            }
            await styled(s);
        }
        check(q(".ex-os-file", c1).textContent === W.none && str(one.Status) !== "", "the picture's row reads something else");
        await realClick(resetOf(W.style, c1), "the style's reset");
        await styled(0);
        out.records.push({ line: 2612, check: "Style picks a cross, a circle, a dot or a picture, and the card shows the rows PadForge has for it, in its order" });

        B.step("the cross");
        // A cross with arms of 30, 6 wide and 10 from the middle, in red and
        // with no outline.
        await B.typeThenLeave(box(W.length, c1), "30", W.length);
        await B.typeThenLeave(box(W.gap, c1), "10", W.gap);
        await B.slide(q("input.ui-slider", rowOf(W.thickness, c1)), 6, W.thickness);
        await B.typeThenLeave(box(W.color, c1), "FF0000", W.color);
        await B.waitFor(function () { return one.Length === 30 && one.Gap === 10 && one.Thickness === 6 && one.ColorR === 255 && one.ColorG === 0; }, 8000, "the cross's numbers");
        if (one.Outline) await realClick(q('input[aria-label="' + W.outline + '"]', c1).closest("label"), W.outline);
        await B.waitFor(function () { return one.Outline === false; }, 8000, "no outline");
        await holds(one, { Length: 30, Gap: 10, Thickness: 6, ColorR: 255, ColorG: 0, ColorB: 0, Outline: false }, "the cross");
        var RED = [255, 0, 0, 255], NONE = [0, 0, 0, 0];
        await B.slide(qa("input.ui-slider", rowOf(W.opacity, c1))[0], 1, W.opacity);
        await previews(one, 20, 0, RED, "the right arm");
        await previews(one, -20, 0, RED, "the left arm");
        await previews(one, 0, 20, RED, "the lower arm");
        await previews(one, 0, 3, NONE, "the gap");
        await realClick(q('input[aria-label="' + W.tee + '"]', c1).closest("label"), W.tee);
        await previews(one, 0, -20, NONE, "the top arm of a T");
        await realClick(q('input[aria-label="' + W.dot + '"]', c1).closest("label"), W.dot);
        await previews(one, 0, 0, RED, "the dot");
        await B.typeThenLeave(box(W.rotation, c1), "90", W.rotation);
        await previews(one, 20, 0, NONE, "a T on its side");
        out.records.push({ line: 2608, check: "the preview is PadForge's own drawing and follows each setting: a cross's arms, gap, dot, T shape, color and rotation" });
        check(q("input.dz-value-edit", rowOf(W.outlineWidth, c1)).disabled && q(".ex-os-swatch", rowOf(W.outlineColor, c1)).disabled, "the outline's rows do not rest without it");
        await realClick(q('input[aria-label="' + W.outline + '"]', c1).closest("label"), W.outline);
        await B.waitFor(function () { return one.Outline === true && !box(W.outlineWidth, c1).disabled; }, 8000, "the outline on");
        await B.typeThenLeave(box(W.outlineWidth, c1), "4", W.outlineWidth);
        await B.typeThenLeave(box(W.outlineColor, c1), "#00FF00", W.outlineColor);
        await holds(one, { OutlineThickness: 4, OutlineR: 0, OutlineG: 255, OutlineB: 0 }, "the outline");
        out.records.push({ line: 2822, check: "Outline Width and Outline Color rest while the outline is off, and set it once it is on" });
        var swatch = q(".ex-os-swatch", rowOf(W.color, c1)), picker = q(".ex-os-picker", c1);
        check(picker.hidden, "the picker starts open");
        await realClick(swatch, "the color's button");
        await B.waitFor(function () { return shows(picker) && swatch.getAttribute("aria-pressed") === "true"; }, 3000, "the picker");
        await realClick(swatch, "the color's button");
        check(picker.hidden, "the picker does not close");
        out.records.push({ line: 2774, check: "Color typed as RRGGBB sets the color, and its button shows and hides the picker" });
        await B.typeThenLeave(box(W.offset, c1), "-12", "the offset from the left");
        await B.typeThenLeave(box(W.offset, c1, 1), "34", "the offset from the top");
        await holds(one, { OffsetX: -12, OffsetY: 34 }, "the offset");
        await realClick(resetOf(W.offset, c1), "the offset's reset");
        await B.waitFor(function () { return one.OffsetX === 0 && one.OffsetY === 0; }, 8000, "the offset's reset");
        out.records.push({ line: 2629, check: "Offset From Center typed sets both offsets, and its reset takes both back" });
        if (args.pause) {
            // Everything of a cross on the page, for a picture of it.
            await B.sleep(args.pause);
        }

        B.step("a picture");
        select.value = "3";
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await B.waitFor(function () { return one.IsImage === true && !shows(rowOf(W.color, c1)); }, 8000, "the picture's rows");
        // 60 by 40: blue at the left, clear at the right.
        var canvas = document.createElement("canvas");
        canvas.width = 60;
        canvas.height = 40;
        var g = canvas.getContext("2d");
        g.fillStyle = "#0000FF";
        g.fillRect(0, 0, 30, 40);
        var png = await new Promise(function (done) { canvas.toBlob(done, "image/png"); });
        await realClick(resetOf(W.rotation, c1), "the rotation's reset");
        async function browse(blob, name) {
            pick(blob, name);
            await realClick(qa(".ex-button", rowOf(W.picture, c1)).filter(function (b) { return b.textContent === W.browse; })[0], W.browse);
            var stem = name.replace(/\.\w+$/, "");
            await B.waitFor(function () { return str(one.ImageName).indexOf(stem) === 0 && q(".ex-os-file", c1).textContent === one.ImageName; }, 10000, "the picture " + name);
        }
        await browse(png, "crosshair click.png");
        check(one.ImageWidth === 60 && one.ImageHeight === 40, "the picture is not at its own size: " + one.ImageWidth + " by " + one.ImageHeight);
        await previews(one, -15, 0, [0, 0, 255, 255], "the picture's left");
        await previews(one, 15, 0, NONE, "the picture's right");
        out.records.push({ line: 2745, check: "Browse takes a picture from this computer, keeps it with the box, and shows it at its own size with its clear parts clear" });
        await B.typeThenLeave(box(W.size, c1), "120", "the width");
        await B.waitFor(function () { return one.ImageWidth === 120 && one.ImageHeight === 80; }, 8000, "the height to follow the width");
        await realClick(q('input[aria-label="' + W.keep + '"]', c1).closest("label"), W.keep);
        await B.waitFor(function () { return one.KeepProportions === false; }, 8000, W.keep);
        await B.typeThenLeave(box(W.size, c1, 1), "20", "the height");
        await B.waitFor(function () { return one.ImageWidth === 120 && one.ImageHeight === 20; }, 8000, "the height alone");
        await realClick(qa(".ex-button", rowOf(W.size, c1)).filter(function (b) { return b.textContent === W.ownSize; })[0], W.ownSize);
        await B.waitFor(function () { return one.ImageWidth === 60 && one.ImageHeight === 40; }, 8000, "Picture's Own Size");
        out.records.push({ line: 2751, check: "a picture's width and height move together while Keep Proportions is on and alone while it is off, and Picture's Own Size puts both back" });
        // An icon with a PNG in it, 32 by 32 and green.
        canvas.width = canvas.height = 32;
        g.fillStyle = "#00FF00";
        g.fillRect(0, 0, 32, 32);
        var inner = new Uint8Array(await (await new Promise(function (done) { canvas.toBlob(done, "image/png"); })).arrayBuffer());
        var ico = new Uint8Array(22 + inner.length), dv = new DataView(ico.buffer);
        dv.setUint16(2, 1, true);
        dv.setUint16(4, 1, true);
        ico[6] = ico[7] = 32;
        dv.setUint16(10, 1, true);
        dv.setUint16(12, 32, true);
        dv.setUint32(14, inner.length, true);
        dv.setUint32(18, 22, true);
        ico.set(inner, 22);
        await browse(new Blob([ico]), "crosshair icon.ico");
        await B.waitFor(function () { return one.ImageWidth === 32 && one.ImageHeight === 32; }, 8000, "the icon's own size");
        await previews(one, 8, 8, [0, 255, 0, 255], "the icon");
        out.records.push({ line: 2752, check: "an icon file is a crosshair's picture too" });
        await realClick(resetOf(W.picture, c1), "the picture's reset");
        await B.waitFor(function () { return q(".ex-os-file", c1).textContent === W.none; }, 8000, "the picture's reset");

        B.step("Reset All");
        var back = qa(".ex-os-actions button", c1)[1];
        check(back.textContent === W.resetAll && back.title === "Reset " + str(one.Title), "Reset All's words or tooltip differ");
        await realClick(back, W.resetAll);
        await B.waitFor(function () { return one.StyleIndex === 0 && one.Length !== 30 && one.TShape === false && one.KeepProportions === true && one.Outline === true; }, 8000, "Reset All");
        out.records.push({ line: 2583, check: "Reset All, with the crosshair's name in its tooltip, puts every setting back" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        if (asked) asked.stop();
        try {
            while (all().length > 1) {
                M.invoke(all()[all().length - 1], "RemoveCommand");
                await B.sleep(500);
            }
            if (!out.ok && all()[0]) M.invoke(all()[0], "ResetAllCommand");
            await B.sleep(800);
        } catch (e2) { }
    }
    return out;
})()
