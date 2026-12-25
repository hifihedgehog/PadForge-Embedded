// Checks the Screen Overlay's tile and page (Views/ExtrasPage.xaml,
// ScreenOverlayTile and ScreenOverlayPage) and the dialog that Choose What It
// Shows opens (Views/KeyboardScreenDialog.xaml), through the page, on a box
// with one overlay, off. The settings need no display, so any box will do.
//
// - The tile under On Screen: its words and its switch. Its face opens the
//   page, and the crumb goes back.
// - Add Overlay adds a second overlay's card and its part of the display's
//   picture, and Remove, shown while there are several, takes both away.
// - The display's picture: a drag moves an overlay and its corner sizes it,
//   both held on the display. The arrow keys move it.
// - The card: the switch, the opacity, the place and the size typed, with
//   their resets, and Reset All.
// - The dialog: the modes, the preview of a picture the script draws, the
//   zoom, the pan and Save.
//
// The script puts back what it changed. The picture it picks stays with the
// box, as a person's does.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml"), DLG = "Views/KeyboardScreenDialog.xaml";
    // PadForge's words (Strings.resx).
    var W = {
        on: "On", off: "Off", group: "On Screen", name: "Screen Overlay", enable: "Enable Screen Overlay", add: "Add Overlay",
        remove: "Remove", resetAll: "Reset All", opacity: "Opacity", place: "Place on Screen", back: "Reset Position", size: "Size",
        choose: "Choose What It Shows\u2026", zoom: "Zoom", choosePicture: "Choose Picture\u2026"
    };
    var LINE = "A picture, timer or clock on this device\u2019s own display.";
    var ownClick = HTMLInputElement.prototype.click, asked = null;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function r() { return M.root(); }
    function e() { var x = r(); return x && x.Live && x.Live.Engine; }
    function overlays() { return (e() && e().ScreenOverlays) || []; }
    function stage() { return r().OverlayStage; }
    function spot(n) { return (stage().Spots || []).filter(function (s) { return s.Number === n; })[0]; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="ScreenOverlay"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="ScreenOverlay"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function cards() { return qa(".ex-os-cards > .ex-extra-card", page()); }
    function boxes() { return qa(".ex-os-spot", page()); }
    function map() { return q(".ex-os-map", page()); }
    function rowOf(words, c) { return qa(".setting-row", c).filter(function (x) { return shows(x) && q(".ex-label", x).textContent === words; })[0]; }
    function dlg() { var s = r().Main.Settings, d = s && s.KeyboardScreenDialog; return d && d.$id !== undefined ? d : null; }
    function frame() { return q(".pr-dialog.ks-dialog"); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The box's own values of the overlay, on a connection of its own.
    async function holds(item, want, what) {
        for (var tries = 0; ; tries++) {
            var f = await B.fresh();
            var wrong = Object.keys(want).filter(function (p) { return Math.abs(f.get(item.$id, p) - want[p]) > 0.001; });
            if (!wrong.length) return;
            if (tries === 5) throw new Error(what + ": the box holds " + wrong.map(function (p) { return p + " " + f.get(item.$id, p); }).join(", "));
            await B.sleep(300);
        }
    }

    try {
        check(B && M, "the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile() && stage(); }, 20000, "the box's Dashboard, the tile and the display's stage");
        check(overlays().length === 1 && overlays()[0].Enabled === false, "the run starts with one overlay, off");

        B.step("the tile");
        var t = tile(), grid = t.closest(".ex-tiles");
        check(grid.previousElementSibling.textContent === W.group, "the tile is not under On Screen");
        check(q(".ex-tile-title", t).textContent === W.name && q(".ex-tile-line", t).textContent === LINE, "the tile's words differ");
        async function tileSwitch(on) {
            await realClick(q('input[aria-label="' + W.name + '"]', t).closest("label"), "the tile's switch");
            await B.waitFor(function () { return overlays()[0].Enabled === on && q(".ex-state", t).textContent === (on ? W.on : W.off); }, 8000, "the tile's switch to turn the overlay " + (on ? "on" : "off"));
        }
        await tileSwitch(true);
        await tileSwitch(false);
        out.records.push({ line: 496, check: "the tile under On Screen shows its words, and its switch pressed with the mouse turns the overlays on and off" });

        B.step("open and back");
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "the Screen Overlay's page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        check(document.activeElement === q(".ex-open", tile()), "the focus did not go back to the tile");
        asked = B.asks(["OverlayPageOpen"]);
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && cards().length === 1 && boxes().length === 1; }, 5000, "the page with one card and one part of the picture");
        await B.waitFor(function () { return asked.got.length > 0; }, 2000, "the box to hear that the page is open");
        check(asked.got[0].arg.key === "ScreenOverlay" && asked.got[0].arg.open === true, "the page said something else as it opened");
        await B.waitFor(function () { return asked.got.length > 1; }, 8000, "the page to say it again");
        asked.stop();
        asked = null;
        out.records.push({ line: 2432, check: "the tile's face opens the page, which tells the box that it is open and goes on telling it, and the crumb shows the catalog again" });
        check(shows(q(".ex-os-none", page())) === (stage().HasDisplay !== true), "the line on a missing display differs from the box");
        check(q(".ex-os-none", page()).textContent === "PadForge is not on a display now, so no overlay shows.", "the line on a missing display reads something else");

        B.step("add and remove");
        var one = overlays()[0], c1 = cards()[0];
        check(q(".ex-card-title", c1).textContent === str(one.Title) && q(".ex-os-status", c1).textContent === str(one.Status), "the card's head differs from the box's");
        check(!shows(qa(".ex-os-actions button", c1)[0]), "Remove shows with one overlay");
        await realClick(qa(".ex-page-head button", page()).filter(function (b) { return b.textContent === W.add; })[0], W.add);
        await B.waitFor(function () { return overlays().length === 2 && cards().length === 2 && boxes().length === 2; }, 8000, "a second overlay's card and its part of the picture");
        check(cards()[0] === c1, "the first card was made anew");
        var remove = qa(".ex-os-actions button", cards()[1])[0];
        check(shows(remove) && remove.textContent === W.remove, "Remove does not show with several overlays");
        await realClick(remove, W.remove);
        await B.waitFor(function () { return overlays().length === 1 && cards().length === 1 && boxes().length === 1; }, 8000, "the second overlay to go");
        out.records.push({ line: 2450, check: "Add Overlay brings a second overlay's card and its part of the display's picture, and Remove, shown while there are several, takes both away" });

        B.step("the display's picture");
        var W0 = stage().Width, H0 = stage().Height;
        check(Math.abs(map().clientWidth / map().clientHeight - W0 / H0) < 0.02, "the picture does not have the display's shape");
        var s0 = spot(1), b1 = boxes()[0];
        function stands(s) {
            var m = map().getBoundingClientRect(), b = b1.getBoundingClientRect(), k = m.width / W0;
            return Math.abs(b.left - m.left - s.Left * k) < 1.5 && Math.abs(b.top - m.top - s.Top * k) < 1.5 && Math.abs(b.width - s.Width * k) < 1.5 && Math.abs(b.height - s.Height * k) < 1.5;
        }
        check(stands(s0), "the overlay does not stand where the box says");
        B.reachable(b1, "the overlay on the picture");
        var k = map().getBoundingClientRect().width / W0, b = b1.getBoundingClientRect();
        var x = b.left + b.width / 2, y = b.top + 6;
        await B.mouseDrag([[x, y], [x + 40, y + 20], [x + 80, y + 30]]);
        await B.waitFor(function () { return spot(1).Left !== s0.Left && stands(spot(1)); }, 5000, "the drag to move the overlay");
        var s1 = spot(1);
        check(Math.abs(s1.Left - s0.Left - 80 / k) <= 3 && Math.abs(s1.Top - s0.Top - 30 / k) <= 3 && s1.Width === s0.Width && s1.Height === s0.Height,
            "the drag moved it to " + [s1.Left, s1.Top, s1.Width, s1.Height].join(" "));
        await holds(one, { Left: s1.Left, Top: s1.Top }, "the drag");
        b = b1.getBoundingClientRect();
        await B.mouseDrag([[b.left + b.width / 2, b.top + 6], [b.left - 2000, b.top - 100], [b.left - 2000, b.top - 2000]]);
        await B.waitFor(function () { return spot(1).Left === 0 && spot(1).Top === 0 && stands(spot(1)); }, 5000, "a drag past the corner to end in it");
        var c = q(".ex-os-corner", b1).getBoundingClientRect();
        await B.mouseDrag([[c.right - 5, c.bottom - 5], [c.right + 20, c.bottom + 5], [c.right + 35, c.bottom + 15]]);
        await B.waitFor(function () { return spot(1).Width !== s0.Width && stands(spot(1)); }, 5000, "the corner to size it");
        var s2 = spot(1);
        check(s2.Left === 0 && s2.Top === 0 && Math.abs(s2.Width - s0.Width - 40 / k) <= 3 && Math.abs(s2.Height - s0.Height - 20 / k) <= 3,
            "the corner sized it to " + [s2.Left, s2.Top, s2.Width, s2.Height].join(" "));
        await holds(one, { Left: 0, Top: 0, Width: s2.Width, Height: s2.Height }, "the corner");
        check(await B.press(b1, "ArrowRight", "the overlay on the picture"), "the arrow key was not taken");
        await B.press(b1, "ArrowDown", "the overlay on the picture");
        await B.waitFor(function () { return spot(1).Left === 1 && spot(1).Top === 1; }, 5000, "the arrow keys to move it");
        async function hold(key, left) {
            await B.holdKey(b1, key, 15);
            check(spot(1).Left === left && stands(spot(1)), "15 presses of a held " + key + " end at " + spot(1).Left + ", not " + left);
        }
        await hold("ArrowRight", 16);
        await hold("ArrowLeft", 1);
        out.records.push({ line: 2522, check: "on the picture of the display a drag moves an overlay, its corner sizes it and the arrow keys move it by a pixel a press, a held key's too, all held on the display, read on a fresh connection" });

        B.step("the card");
        c1 = cards()[0];
        var sw = q('input[aria-label="' + W.enable + '"]', c1);
        await realClick(sw.closest("label"), W.enable);
        await B.waitFor(function () { return overlays()[0].Enabled === true && sw.checked && b1.classList.contains("on"); }, 8000, "the overlay on");
        await realClick(q('button[data-setting-label="' + W.enable + '"]', c1), "the switch's reset");
        await B.waitFor(function () { return overlays()[0].Enabled === false && !sw.checked && !b1.classList.contains("on"); }, 8000, "the switch's reset");
        out.records.push({ line: 2489, check: "Enable Screen Overlay pressed with the mouse sets the overlay's Enabled, and its reset puts it back" });
        var edit = q("input.dz-value-edit", rowOf(W.opacity, c1));
        await B.typeThenLeave(edit, "45", W.opacity);
        await B.waitFor(function () { return overlays()[0].OpacityPercent === 45; }, 8000, "the typed opacity");
        await B.slide(q("input.ui-slider", c1), 0.6, W.opacity);
        await B.waitFor(function () { return overlays()[0].OpacityPercent === 60 && edit.value === "60"; }, 8000, "the slid opacity");
        await holds(one, { Opacity: 0.6 }, "the opacity");
        await realClick(q('button[data-setting-label="' + W.opacity + '"]', c1), "the opacity's reset");
        await B.waitFor(function () { return overlays()[0].OpacityPercent === 80 && edit.value === "80"; }, 8000, "the opacity's reset");
        out.records.push({ line: 2503, check: "Opacity typed as a percent and slid sets the overlay's opacity, and its reset puts it back" });
        var place = qa("input", rowOf(W.place, c1)), size = qa("input", rowOf(W.size, c1));
        check(place.length === 2 && size.length === 2, "the place and the size do not have two boxes each");
        check(place[0].value === "1" && place[1].value === "1" && size[0].value === String(s2.Width), "the boxes do not follow the drag");
        await B.typeThenLeave(size[0], "640", "the width");
        await B.waitFor(function () { return spot(1).Width === 640; }, 5000, "the typed width");
        await B.typeThenLeave(place[0], "5000", "the place from the left");
        await B.waitFor(function () { return spot(1).Left === W0 - 640 && place[0].value === String(W0 - 640); }, 5000, "a place past the display to end at its edge");
        await B.typeThenLeave(size[1], "10", "the height");
        await B.waitFor(function () { return spot(1).Height === 60 && size[1].value === "60"; }, 5000, "a height under the least to end at it");
        await holds(one, { Left: W0 - 640, Width: 640, Height: 60 }, "the typed place");
        await realClick(q('button[data-setting-label="' + W.size + '"]', c1), "the size's reset");
        await B.waitFor(function () { return spot(1).Width === 320 && spot(1).Height === 240 && spot(1).Left === W0 - 640; }, 5000, "the size's reset");
        await realClick(qa(".ex-button", c1).filter(function (x) { return x.textContent === W.back; })[0], W.back);
        await B.waitFor(function () { return spot(1).Left === (W0 - 320) / 2 && spot(1).Top === (H0 - 240) / 2 && stands(spot(1)); }, 5000, "Reset Position to put it in the middle");
        out.records.push({ line: 2515, check: "Place on Screen and Size typed set the overlay's place and size, held on the display and to the least size, and Reset Position puts it back in the middle" });

        B.step("the dialog");
        var before = str(one.ShowsText);
        await realClick(qa(".ex-button", c1).filter(function (x) { return x.textContent === W.choose; })[0], W.choose);
        await B.waitFor(function () { return dlg() && frame(); }, 8000, "the dialog");
        var d = dlg();
        function mode(value) {
            var at = -1;
            (d.ModeBoxItems || []).forEach(function (m, i) { if (m.Value === value) at = i; });
            check(at >= 0, "Show offers no " + value);
            var select = q("select.ks-select", frame());
            select.value = String(at);
            select.dispatchEvent(new Event("change", { bubbles: true }));
        }
        var img = q(".ks-preview-image", frame()), first = d.PreviewPng;
        mode("Clock");
        await B.waitFor(function () { return d.PreviewPng !== first && !img.hidden && img.naturalWidth > 0; }, 8000, "the clock's preview");
        check(Math.abs(img.naturalWidth - 2 * d.PreviewImageWidth) <= 1 && img.getBoundingClientRect().width > 100, "the preview is not the view's size");
        var clock = d.PreviewPng;
        mode("Picture");
        await B.waitFor(function () { return d.PictureRowVisible === true && d.PreviewPng !== clock; }, 8000, "Chosen Picture");
        check(d.ZoomRowVisible === false && !shows(qa(".ks-number", frame())[0]), "the zoom shows without a picture");
        // A picture 400 by 300, a quarter of it red, by the page's own picker.
        var canvas = document.createElement("canvas");
        canvas.width = 400;
        canvas.height = 300;
        var g = canvas.getContext("2d");
        g.fillStyle = "#1030C0";
        g.fillRect(0, 0, 400, 300);
        g.fillStyle = "#E02020";
        g.fillRect(0, 0, 200, 150);
        var blob = await new Promise(function (done) { canvas.toBlob(done, "image/png"); });
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            var input = this, dt = new DataTransfer();
            dt.items.add(new File([blob], "overlay click.png", { type: "image/png" }));
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
        await realClick(qa(".ks-button", frame()).filter(function (x) { return x.textContent === W.choosePicture; })[0], W.choosePicture);
        await B.waitFor(function () { return d.ZoomRowVisible === true && shows(qa(".ks-number", frame())[0]); }, 10000, "the zoom's row with the picture");
        check(d.PanRowVisible === false, "the pan shows at 100 percent");
        async function share() {
            var i = new Image();
            i.src = d.PreviewPng;
            await i.decode();
            var p = document.createElement("canvas");
            p.width = i.naturalWidth;
            p.height = i.naturalHeight;
            var x2 = p.getContext("2d");
            x2.drawImage(i, 0, 0);
            var px = x2.getImageData(0, 0, p.width, p.height).data, red = 0, blue = 0;
            for (var n = 0; n < px.length; n += 4) {
                if (px[n] > 180 && px[n + 2] < 80) red++;
                else if (px[n + 2] > 150 && px[n] < 60) blue++;
            }
            return red / (red + blue);
        }
        var at100 = await share();
        check(Math.abs(at100 - 0.25) < 0.02, "at 100 percent " + at100.toFixed(3) + " of the preview is red");
        var number = qa(".ks-number", frame());
        await B.typeThenLeave(number[0], "200", W.zoom);
        await B.waitFor(function () { return d.PanRowVisible === true && d.ZoomBoxText === "200"; }, 8000, "the zoom typed, and the pan's row");
        await B.waitFor(function () { return share().then(function (s) { share.last = s; }) && share.last > 0.98; }, 8000, "the preview to show the picture's first quarter");
        await B.typeThenLeave(number[1], "200", "Pan X");
        await B.waitFor(function () { return d.PanXBoxText === "200"; }, 8000, "the pan typed");
        await B.waitFor(function () { return share().then(function (s) { share.last = s; }) && share.last < 0.02; }, 8000, "the preview to show the second quarter");
        out.records.push({ line: 58, file: DLG, check: "the preview shows the overlay's own view: the clock, and a picture chosen on this computer, whole at 100 percent" });
        out.records.push({ line: 108, file: DLG, check: "Zoom, shown once there is a picture, typed as 200 shows a quarter of it, and Pan X typed moves that part" });
        await realClick(q('button[data-setting-label="' + W.zoom + '"]', frame()), "the zoom's reset");
        await B.waitFor(function () { return d.ZoomBoxText === "100" && d.PanRowVisible === false && d.PanXBoxText === "0"; }, 8000, "the zoom's reset");
        await B.typeThenLeave(number[0], "150", W.zoom);
        await B.waitFor(function () { return d.ZoomBoxText === "150"; }, 8000, "the zoom typed again");
        await realClick(q(".ember-primary", frame()), "Save");
        await B.waitFor(function () { return !dlg() && !frame() && str(one.ShowsText) !== before; }, 8000, "the dialog to close with the picture");
        check(q(".ex-os-shows", c1).textContent === str(one.ShowsText) && q(".ex-os-spot-shows", b1).textContent === str(one.ShowsText), "Shows does not follow");
        out.records.push({ line: 2499, check: "Choose What It Shows opens the dialog, and what is saved there stands on the card and on the display's picture" });

        B.step("Reset All");
        var all = qa(".ex-os-actions button", c1)[1];
        check(all.textContent === W.resetAll && all.title === "Reset " + str(one.Title), "Reset All's words or tooltip differ");
        M.set(one, "Opacity", 0.3);
        await B.typeThenLeave(size[0], "500", "the width");
        await B.waitFor(function () { return spot(1).Width === 500; }, 5000, "another width");
        await realClick(all, W.resetAll);
        await B.waitFor(function () { return one.OpacityPercent === 80 && str(one.ShowsText) === before && spot(1).Width === 320 && spot(1).Left === (W0 - 320) / 2; }, 8000, "Reset All");
        out.records.push({ line: 2474, check: "Reset All puts back the switch, what the overlay shows, its opacity, its place and its size" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        if (asked) asked.stop();
        try {
            if (dlg()) M.invoke(dlg(), "Cancel");
            while (overlays().length > 1) {
                M.invoke(overlays()[overlays().length - 1], "RemoveCommand");
                await B.sleep(500);
            }
            if (!out.ok && overlays()[0]) M.invoke(overlays()[0], "ResetAllAndSize");
            await B.sleep(800);
        } catch (e2) { }
    }
    return out;
})()
