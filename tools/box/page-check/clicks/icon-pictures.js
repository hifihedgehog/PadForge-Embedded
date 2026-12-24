// Checks the pictures of the icon picker (Views/IconPicker.xaml) and of a
// menu cell (Views/PadPage.xaml 16959-16963) on a box, with pictures the run
// draws itself. The run makes slot 1 when the box lists none, a menu with
// New Menu's command, and picks the menu's first cell. Then:
// - Browse Files with one picture keeps it in the box's "kept" folder, sets
//   the cell's IconName to it and shows it on the Icon row, 16 square, in
//   the picture's own color.
// - Choose Icon opens on the Images tab, since the icon is a picture
//   (Prepare, IconPicker.xaml.cs 63-91).
// - Browse Files with a package of many pictures registers it and opens the
//   picker again on the Images tab under the same button (311-313): a tile
//   for each picture, named by its file, a wide and a tall picture fit whole
//   in 80 square, each in its own color, and the browser fetches those near
//   the view alone.
// - A second package, below the first, is scrolled into view when it is
//   browsed (ScrollToPackage, 204-212).
// - A tile's press picks its picture: the cell's IconName is the package's
//   reference, and the Icon row shows it.
// - A package with one picture is chosen at once (336-343).
// - The computer's file picker closed with no file closes the picker and
//   changes nothing.
// - A text file, which PadForge's dialog does not list (Strings.resx 3640 at bb59658c8),
//   answers it as canceled.
// - A text file with a picture's name is stored, since PadForge stores the
//   file its dialog hands over without reading it (BrowseFromDisk 346), and
//   the Icon row shows the placeholder in place of a picture.
// At the end the run removes the menu, the packages from the registry and
// the slot if it made it. The pictures the box kept go with its next start
// (model/PageRoot.Packages.cs, SweepKept). The packages stay beside its
// program, as PadForge leaves them: delete IconRun*.pficons and the three
// Icons*.pficons its Create Package made there after the run. Copy the
// settings first and put them back after.
// window.__boxClick: many (pictures in the first package, 300 unless given).
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var PICKER = "Views/IconPicker.xaml";
    var out = B.result(PICKER);
    var pad = null, made = false, menu = null, cell = null, choose = null, startHash = location.hash;
    var ownClick = HTMLInputElement.prototype.click, ownAnchorClick = HTMLAnchorElement.prototype.click;
    var packagesWas = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function idOf(v) { return v && typeof v === "object" ? (v.$id !== undefined ? v.$id : v.$ref) : undefined; }
    function deref(v) { return v && typeof v === "object" && v.$ref !== undefined ? M.byId(v.$ref) : v; }
    function shown(node) { return !!node && node.getClientRects().length > 0; }
    function q(sel) { return document.querySelector(sel); }
    function padOf(root) { return list(root && root.Pads).filter(function (p) { return p && p.PadIndex === 0; })[0] || null; }
    function now() { return M.byId(pad.$id); }
    function c() { return M.byId(cell); }
    function pk() { return deref(now().IconPicker) || null; }
    function box() { return q(".icon-picker-layer > .icon-picker"); }
    function record(file, line, check) { out.records.push({ file: file, line: line, check: check }); }
    function packageNames() { return list(M.root().IconPackages).map(function (p) { return deref(p).Name; }); }

    // -- Pictures and files --

    // A PNG of one color, w by h, with an edge of clear pixels round it so
    // the middle and the corner tell the picture's place apart.
    async function png(w, h, color) {
        var cv = document.createElement("canvas");
        cv.width = w; cv.height = h;
        var g = cv.getContext("2d");
        g.fillStyle = color;
        g.fillRect(0, 0, w, h);
        return new Uint8Array(await (await new Promise(function (r) { cv.toBlob(r, "image/png"); })).arrayBuffer());
    }
    // The middle pixel of a picture on the page, as r,g,b.
    function middle(img) {
        var cv = document.createElement("canvas");
        cv.width = img.naturalWidth; cv.height = img.naturalHeight;
        var g = cv.getContext("2d", { willReadFrequently: true });
        g.drawImage(img, 0, 0);
        var d = g.getImageData(Math.floor(cv.width / 2), Math.floor(cv.height / 2), 1, 1).data;
        return [d[0], d[1], d[2], d[3]];
    }
    function is(rgb, want, by) { return rgb[3] === 255 && want.every(function (v, i) { return Math.abs(rgb[i] - v) <= by; }); }
    // The page's file picker answers with these files when it opens, or
    // closes with none.
    function handFiles(files) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var input = this;
            if (!files) {
                setTimeout(function () { input.dispatchEvent(new Event("cancel")); }, 0);
                return;
            }
            var dt = new DataTransfer();
            files.forEach(function (f) { dt.items.add(f); });
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    // The shell's save of a handed file, caught.
    var handed = [];
    HTMLAnchorElement.prototype.click = function () {
        if (this.hasAttribute("download") && String(this.getAttribute("href") || "").indexOf("/transfer/") === 0) {
            handed.push(this.getAttribute("href"));
            return;
        }
        return ownAnchorClick.apply(this, arguments);
    };
    // A package of pictures, made by the box's own Create Package and taken
    // back off its registry, as bytes.
    async function packageOf(files) {
        var was = packageNames();
        handed = [];
        var tokens = await window.BoxBlissBox.postFiles(files);
        if (tokens.length !== files.length) throw new Error("the box took " + tokens.length + " of " + files.length + " pictures");
        M.invoke(M.root(), "IconPackageCreate_Click", { tokens: tokens });
        await B.waitFor(function () { return handed.length === 1; }, 30000, "the package the box made");
        var bytes = new Uint8Array(await (await fetch(handed[0], { credentials: "same-origin", cache: "no-store" })).arrayBuffer());
        var name = await B.waitFor(function () { return packageNames().filter(function (n) { return was.indexOf(n) < 0; })[0]; }, 8000, "the package in the registry");
        M.invoke(M.root(), "IconPackageRemove_Click", { name: name });
        await B.waitFor(function () { return packageNames().length === was.length; }, 8000, "the package's removal");
        return bytes;
    }

    // -- The picker --

    async function open(what) {
        if (pk()) throw new Error("a picker is open before " + what);
        B.click(choose, what);
        await B.waitFor(function () { return !!pk(); }, 20000, "the pad's IconPicker after " + what);
        return B.waitFor(function () { var b = box(); return shown(b) && b; }, 5000, "the picker to show after " + what);
    }
    async function browse(files, what) {
        handFiles(files);
        var h = B.asks(["Browse_Click"]);
        B.click(box().querySelector(".icon-picker-browse"), "Browse Files");
        await B.waitFor(function () { return h.got.length > 0; }, 20000, "Browse_Click for " + what);
        h.stop();
        if (h.got.length !== 1) throw new Error("Browse Files sent " + h.got.length + " calls for " + what);
        var tokens = h.got[0].arg && h.got[0].arg.tokens;
        if (files ? list(tokens).length !== 1 : tokens !== undefined) throw new Error("Browse Files sent " + list(tokens).length + " files for " + what);
    }
    async function closed(what) {
        await B.waitFor(function () { return !pk(); }, 20000, "the picker to close after " + what);
        await B.waitFor(function () { return !q(".icon-picker-layer"); }, 3000, "the picker's layer to go after " + what);
    }
    function rowPicture() { return choose.closest(".row-option-line").querySelector("img.menus-cell-picture"); }
    async function rowShows(rgb, what) {
        var img = await B.waitFor(function () { var i = rowPicture(); return shown(i) && i.complete && i.naturalWidth > 0 && i; }, 8000, "the Icon row's picture after " + what);
        var r = img.getBoundingClientRect(), at = middle(img);
        if (Math.round(r.width) !== 16 || Math.round(r.height) !== 16) throw new Error("the Icon row's picture is " + r.width + " by " + r.height + " after " + what);
        if (!is(at, rgb, 2)) throw new Error("the Icon row's picture is " + at.join(",") + " in its middle, not " + rgb.join(",") + ", after " + what);
        if (img.title !== c().IconName) throw new Error("the Icon row's picture is not tipped with its IconName after " + what);
        return img;
    }
    function packages() { return Array.prototype.slice.call(box().querySelectorAll(".icon-picker-package")); }
    function tilesOf(name) { return Array.prototype.slice.call(name.nextElementSibling.querySelectorAll(".icon-picker-tile")); }
    function loaded(img) { return img && img.complete && img.naturalWidth > 0; }

    try {
        if (!B || !M || !window.BoxBlissBox) throw new Error("the kit, the page's model or the file picker is missing");
        B.deadline(args.limitMs || 240000);
        var root = await B.waitFor(function () { var r = M.root(); return r && Array.isArray(r.Pads) && Array.isArray(r.IconPackages) && r; }, 20000, "the graph");
        packagesWas = packageNames();
        pad = padOf(root);
        if (!pad) {
            if (list(root.Pads).length) throw new Error("slot 1 is not listed");
            M.invoke(root, "CreateController", { Type: "Xbox", Device: null });
            pad = await B.waitFor(function () { return padOf(M.root()); }, 10000, "slot 1");
            made = true;
        }
        location.hash = "#/pad/1";

        B.step("the pictures");
        var many = args.many || 300, files = [], t0 = performance.now();
        // The first is wide, the second tall, and the rest square, the size
        // real packs hold. Each has a color of its own.
        function colorOf(i) { return [(i * 37) % 256, (i * 91 + 40) % 256, (i * 53 + 120) % 256]; }
        function css(rgb) { return "rgb(" + rgb.join(",") + ")"; }
        function named(i) { return "p" + String(i).padStart(4, "0") + ".png"; }
        for (var i = 0; i < many; i++) {
            var w = i === 0 ? 400 : i === 1 ? 100 : 96, h = i === 0 ? 100 : i === 1 ? 400 : 96;
            files.push(new File([await png(w, h, css(colorOf(i)))], named(i), { type: "image/png" }));
        }
        var t1 = performance.now();
        var bigBytes = await packageOf(files);
        var t2 = performance.now();
        var oneBytes = await packageOf([new File([await png(64, 64, "rgb(10,200,30)")], "only.png", { type: "image/png" })]);
        var fewFiles = [];
        for (i = 0; i < 3; i++) fewFiles.push(new File([await png(64, 64, css([200, 20 + 60 * i, 20]))], "few" + i + ".png", { type: "image/png" }));
        var fewBytes = await packageOf(fewFiles);
        out.notes.push(many + " pictures drawn in " + Math.round(t1 - t0) + " ms, posted and packed in " + Math.round(t2 - t1) + " ms, a package of " + Math.round(bigBytes.length / 1024) + " KB");

        B.step("a menu's first cell");
        B.click(await B.waitFor(function () { var b = document.querySelectorAll(".section-strip-button")[5]; return shown(b) && b.getBoundingClientRect().width > 0 && b; }, 15000, "the section strip"), "Macros & Menus");
        B.click(await B.waitFor(function () { var p = q(".macros-list-card > .macros-list-head > .macros-list-switch"); return shown(p) && p; }, 5000, "the part switch"), "the part switch");
        var before = list(now().Menus).map(idOf);
        B.click(await B.waitFor(function () { var b = q(".macros-list-rule .macros-list-add"); return shown(b) && b; }, 5000, "New Menu"), "New Menu");
        menu = await B.waitFor(function () { var s = now().SelectedMenu; return s && before.indexOf(idOf(s)) < 0 && idOf(s); }, 8000, "the new menu");
        cell = idOf(list(M.byId(menu).Cells)[0]);
        if (idOf(M.byId(menu).SelectedCell) !== cell) {
            var name1 = await B.waitFor(function () { return q(".menus-cells .macro-actions-list > .macro-actions-step .menus-cell-name"); }, 8000, "cell 1");
            var at1 = name1.getBoundingClientRect();
            await B.mouse("mouseMoved", at1.left + at1.width / 2, at1.top + at1.height / 2, 0);
            await B.mouse("mousePressed", at1.left + at1.width / 2, at1.top + at1.height / 2, 1);
            await B.mouse("mouseReleased", at1.left + at1.width / 2, at1.top + at1.height / 2, 0);
        }
        choose = await B.waitFor(function () { var b = q(".menus-cells .macro-actions-step.picked .menus-cell-choose"); return shown(b) && b; }, 8000, "Choose Icon");
        if (shown(rowPicture())) throw new Error("the Icon row shows a picture before any was picked");

        // A loose picture.
        B.step("one picture");
        await open("Choose Icon");
        await browse([new File([await png(200, 100, "rgb(240,30,60)")], "IconRunLoose.png", { type: "image/png" })], "one picture");
        await closed("one picture");
        await B.waitFor(function () { return /IconRunLoose( \(\d+\))?\.png$/.test(c().IconName); }, 8000, "the cell's IconName");
        if (!/^kept[\/\\]IconRunLoose/.test(c().IconName)) throw new Error("the loose picture is stored as " + c().IconName);
        var loose = await rowShows([240, 30, 60], "one picture");
        var f = await B.fresh();
        if (f.get(cell, "IconName") !== c().IconName || typeof f.get(cell, "IconImage") !== "string") throw new Error("a fresh connection reads no picture on the cell");
        out.notes.push("after Browse Files with a picture of 200 by 100, the cell's IconName is " + c().IconName + " and the Icon row shows it 16 square, " + loose.naturalWidth + " by " + loose.naturalHeight + " as the box sends it, in its own color, tipped with the IconName, read on a fresh connection");

        // The package of many.
        B.step("the package of many");
        await open("Choose Icon with a picture");
        if (pk().ImagesPanelVisible !== true) throw new Error("the picker does not open on the Images tab for a cell with a picture");
        var fetchedBefore = performance.getEntriesByType("resource").filter(function (e) { return e.name.indexOf("/picture/") >= 0; }).length;
        performance.setResourceTimingBufferSize(4000);
        var t3 = performance.now();
        await browse([new File([bigBytes], "IconRunBig.pficons")], "the package of many");
        await B.waitFor(function () { var p = pk(); return p && p.ImagesPanelVisible === true && list(p.PackageGroupsItems).length === packagesWas.length + 1 && p.PackageInView >= 0 && box() && packages().length === packagesWas.length + 1; }, 60000, "the picker again with the package");
        var t4 = performance.now(), at = pk().PackageInView, head = packages()[at], tiles = tilesOf(head);
        if (tiles.length !== many) throw new Error("the package shows " + tiles.length + " tiles, not " + many);
        if (tiles.some(function (t, k) { return t.title !== named(k) || t.getAttribute("aria-label") !== named(k); })) throw new Error("a tile is not named by its file");
        await B.waitFor(function () { return [0, 1, 2, 3].every(function (k) { return loaded(tiles[k].querySelector("img")); }); }, 15000, "the first tiles' pictures");
        [[0, 80, 20], [1, 20, 80], [2, 80, 80]].forEach(function (s) {
            var im = tiles[s[0]].querySelector("img"), r = im.getBoundingClientRect(), t = tiles[s[0]].getBoundingClientRect();
            if (im.naturalWidth !== s[1] || im.naturalHeight !== s[2]) throw new Error("tile " + s[0] + "'s picture is " + im.naturalWidth + " by " + im.naturalHeight + ", not " + s[1] + " by " + s[2]);
            if (!is(middle(im), colorOf(s[0]), 2)) throw new Error("tile " + s[0] + " is " + middle(im).join(",") + " in its middle, not " + colorOf(s[0]).join(","));
            if (Math.abs(r.width - (t.width - 8)) > 1.5 || Math.abs(r.height - (t.height - 8)) > 1.5) throw new Error("tile " + s[0] + "'s picture takes " + r.width + " by " + r.height + " of " + t.width + " by " + t.height);
        });
        await B.sleep(1500);
        var fetched = performance.getEntriesByType("resource").filter(function (e) { return e.name.indexOf("/picture/") >= 0; }).length - fetchedBefore;
        if (!(fetched < many)) throw new Error("the page fetched " + fetched + " pictures at once");
        tiles[many - 1].scrollIntoView({ block: "center" });
        await B.waitFor(function () { return loaded(tiles[many - 1].querySelector("img")); }, 8000, "the last tile's picture once in view");
        if (!is(middle(tiles[many - 1].querySelector("img")), colorOf(many - 1), 2)) throw new Error("the last tile is not in its own color");
        record(PICKER, 163, "Browse Files with a package of " + many + " pictures opens the picker again on the Images tab in " + Math.round(t4 - t3) + " ms: a tile for each, named by its file, a picture of 400 by 100 as 80 by 20, one of 100 by 400 as 20 by 80 and one of 96 square as 80 square, each in its own color. "
            + "The page fetched " + fetched + " of them for the view, and the last one once it was scrolled to");
        var bigName = head.textContent;

        // A second package, scrolled into view.
        B.step("a second package");
        await browse([new File([fewBytes], "IconRunFew.pficons")], "a second package");
        await B.waitFor(function () { var p = pk(); return p && list(p.PackageGroupsItems).length === packagesWas.length + 2 && p.PackageInView >= 0 && box() && packages().length === packagesWas.length + 2; }, 60000, "the picker with both packages");
        await B.sleep(400);
        var few = packages()[pk().PackageInView], port = few.closest(".icon-picker-scroll").getBoundingClientRect(), fr = few.nextElementSibling.getBoundingClientRect();
        if (pk().PackageInView !== packagesWas.length + 1 || tilesOf(few).length !== 3) throw new Error("the picker brings package " + pk().PackageInView + " into view");
        if (few.getBoundingClientRect().top < port.top - 1 || fr.bottom > port.bottom + 1) throw new Error("the second package is not in view");
        out.notes.push("the second package, below " + many + " tiles, is scrolled into view when the picker opens on it");

        // A tile's press.
        B.step("a tile");
        var tile = tilesOf(few)[1], sent = B.asks(["Image_Click"]);
        B.click(tile, "a picture's tile");
        await closed("a tile");
        sent.stop();
        var reference = sent.got.length === 1 && sent.got[0].arg && sent.got[0].arg.reference;
        if (!reference || c().IconName !== reference || !/^pficon:/.test(reference)) throw new Error("the tile's press left IconName " + c().IconName);
        await rowShows([200, 80, 20], "a tile");
        f = await B.fresh();
        if (f.get(cell, "IconName") !== reference) throw new Error("a fresh connection reads another IconName");
        record(PICKER, 158, "a press on a picture's tile sends Image_Click with its Reference: the cell's IconName is that reference, the picker closes, and the Icon row shows the picture in its own color. Read on a fresh connection");
        // Its tile reads as the current one when the picker opens again.
        await open("Choose Icon with a package's picture");
        var on = box().querySelectorAll('.icon-picker-tile.image[aria-pressed="true"], .icon-picker-tile.image.current, .icon-picker-tile.image[aria-current="true"]');
        out.notes.push(on.length + " tiles are marked as the cell's own when the picker opens again");

        // A package with one picture.
        B.step("a package of one");
        await browse([new File([oneBytes], "IconRunOne.pficons")], "a package of one");
        await closed("a package of one");
        await B.waitFor(function () { return /^pficon:/.test(c().IconName) && c().IconName !== reference; }, 8000, "the one picture's reference");
        await rowShows([10, 200, 30], "a package of one");
        out.notes.push("a package with one picture is chosen at once: the cell's IconName is its reference and the Icon row shows it");

        // No file, and a file that is no picture.
        B.step("no file");
        var kept = c().IconName;
        await open("Choose Icon before a canceled Browse Files");
        await browse(null, "no file");
        await closed("no file");
        if (c().IconName !== kept) throw new Error("a canceled Browse Files changed the icon");
        await open("Choose Icon before a text file");
        await browse([new File(["not a picture"], "IconRunNotes.txt")], "a text file");
        await closed("a text file");
        if (c().IconName !== kept) throw new Error("a text file changed the icon to " + c().IconName);
        await open("Choose Icon before a text file named as a picture");
        await browse([new File(["not a picture"], "IconRunNotes.png")], "a text file named as a picture");
        await closed("a text file named as a picture");
        await B.waitFor(function () { return /IconRunNotes( \(\d+\))?\.png$/.test(c().IconName) && c().ShowIconGlyph === true && !c().IconImage; }, 8000, "the cell to hold the text file named as a picture");
        await B.waitFor(function () { var g = choose.closest(".row-option-line").querySelector(".menus-cell-glyph"); return shown(g) && !shown(rowPicture()); }, 3000, "the placeholder on the Icon row");
        record(PICKER, 185, "Browse Files sends Browse_Click once with the file the person picked, or with none when the computer's file picker closes with none: the picker closes, and the icon stays, as it does for a text file. A text file with a picture's name is stored as the icon, as PadForge stores it, and the Icon row shows the placeholder");
        out.notes.push("the packages read " + packageNames().filter(function (n) { return packagesWas.indexOf(n) < 0; }).length + " new names, the first of them the one of many: " + (packageNames().indexOf(bigName) >= 0));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        HTMLAnchorElement.prototype.click = ownAnchorClick;
        try {
            if (pad && M.byId(pad.$id) && pk()) {
                M.invoke(pk(), "Dismiss");
                await B.waitFor(function () { return !pk(); }, 8000, "the open picker to close");
            }
            if (packagesWas) {
                packageNames().filter(function (n) { return packagesWas.indexOf(n) < 0; }).forEach(function (n) { M.invoke(M.root(), "IconPackageRemove_Click", { name: n }); });
                await B.waitFor(function () { return packageNames().length === packagesWas.length; }, 8000, "the packages' removal");
            }
            if (pad && !made && menu !== null) {
                M.set(now(), "SelectedMenu", M.byId(menu));
                await B.waitFor(function () { return idOf(now().SelectedMenu) === menu; }, 5000, "the test menu to be picked");
                M.invoke(now(), "RemoveMenuCommand");
                await B.waitFor(function () { return list(now().Menus).map(idOf).indexOf(menu) < 0; }, 8000, "the test menu's removal");
            }
            if (made) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: 0 });
                await B.waitFor(function () { return !padOf(M.root()); }, 10000, "the slot's delete");
            }
            location.hash = startHash;
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ", " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
