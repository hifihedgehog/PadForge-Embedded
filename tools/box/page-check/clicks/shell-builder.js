// Checks the colorway builder (pages/shell-builder.js), which New Colorway,
// Edit Colorway and Rename in the picker's menu open
// (ColorwayBuilderDialog.xaml and its code, ColorwaySideEditor.xaml), on a box
// whose first controller draws PadForge's Xbox Series model. The computer's
// file picker is stood in for: the page gets the run's own files. What it
// checks:
// - New Colorway opens the builder with the name selected, a row for every
//   part with no color of its own, the four letters, and the controller drawn
//   from the front and the back.
// - A typed color is painted on the controller at once and its swatch takes
//   it. A press in the open color picker changes the color and its text. The
//   picker that opens under a row at the window's lower edge is scrolled into
//   view with its row. The
//   row's reset takes the color off, and the controller is as before. A color
//   for the button letters shows on all four, one letter takes its own, and
//   the row's reset takes that off.
// - The front's picture turns with a drag, which leaves the dialog and the
//   back's picture as they are, and with the arrow keys. A double-click
//   puts it back, and so does Home, pixel for pixel.
// - Gloss moves by the slider and by a typed value and goes back by its
//   reset.
// - A picture from a file lies on the front of the shell. Its size and the
//   parts it covers change and go back by their resets, and No Picture takes
//   it off. A picture over the full layout goes on and off as well, and the
//   template to paint one on is saved as a file. A file that holds no picture
//   opens one notice and changes nothing. A control of a side's picture is
//   read with the side it is for.
// - A look that is replaced before its picture has come is passed by, and the
//   controller keeps its picture meanwhile.
// - Neither save is on without a name. Cancel and Escape ask before changes
//   are dropped, and then nothing is listed and the focus goes back.
// - A number that is still typed in its box counts: Cancel asks for it, and
//   Save and Use writes it.
// - Save As lists the colorway, stays open on it as Edit Colorway and leaves
//   the pad's pick. Cancel then closes at once.
// - Edit Colorway opens at the first color with the file's values. Save and
//   Use keeps its id with the new color and picks it on the pad, and the
//   controller and Home's card are drawn in it. Rename opens at the name.
// - A new colorway starts from the picked file's colors, and Save and Use
//   lists it and picks it.
// - On a page as narrow as a phone the dialog, the controller and every row
//   stand inside the page.
// - An empty color box has room for its words in the longest languages, on
//   both pages.
// The run takes off the files it saved. The store keeps its last pick, so
// copy the box's settings first and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell, M3 = window.BoxModel3D;
    var args = window.__boxClick || {};
    var out = B.result("Views/ColorwayBuilderDialog.xaml");
    var ownClick = HTMLInputElement.prototype.click, ownLink = HTMLAnchorElement.prototype.click, narrow = false, switched = false;
    var DOTS = String.fromCharCode(0x2026);
    var NAME = "PadForge Builder Check", SECOND = NAME + " Two", NEW = "New Colorway" + DOTS, EDIT = "Edit Colorway", RENAME = "Rename";
    var SAVE = "Save and Use", SAVE_AS = "Save As" + DOTS, LEAVE = "Close Without Saving", FROM = "From a File" + DOTS;
    var SIZE = "Front Picture, Size", COVERS = "Front Picture, Covers";

    function list(v) { return Array.isArray(v) ? v : []; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function seen(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function rec(line, what) { out.records.push({ line: line, check: what }); }
    function pad() { return S.padOf(0); }
    function pickNow() { return M3.modelAppearanceIn(pad().Model3DAppearances, "XboxSeries"); }
    function shells() {
        var root = M.root(), f = root && root.Shells ? list(root.Shells.Families).filter(function (x) { return x && x.Family === "XboxSeries"; })[0] : null;
        return f ? list(f.Choices) : [];
    }
    function ours() { return shells().filter(function (i) { return i.IsFile === true && str(i.Name).indexOf(NAME) === 0; }); }
    function builder() { var r = M.root(), d = r && r.ShellBuilder; return d && typeof d === "object" && d.$id !== undefined ? d : null; }
    function dialog() { var d = q(".sb-dialog"); return seen(d) ? d : null; }
    function notice() { var d = q(".cf-dialog"); return seen(d) ? d : null; }
    function canvas(i) { return qa(".sb-dialog .sb-canvas")[i || 0]; }
    function more() { return q(".model-corner-tools .model-shell-more"); }
    function picker() { var p = q(".model-corner-tools .model-colorway select"); return p && p.boxCombo ? p : null; }
    function footButton(d, words) { return qa(".pr-dlg-foot button", d).filter(function (b) { return b.textContent === words; })[0] || null; }
    // The rows with a color each, and the four letters' swatches.
    function rows() { return qa(".sb-dialog .sb-colors > .setting-row").filter(function (r) { return seen(r) && q(".tb-hex", r); }); }
    function letters() { return qa(".sb-dialog .sb-letter").filter(seen); }
    function hex(i) { return q(".tb-hex", rows()[i]); }
    function field(label) { return qa(".sb-dialog input.sb-text").filter(function (i) { return i.getAttribute("aria-label") === label; })[0]; }
    function byLabel(words) { return qa(".sb-dialog button").filter(function (b) { return b.getAttribute("aria-label") === words; })[0] || null; }
    function slider(words) { return qa(".sb-dialog .ui-slider").filter(function (i) { return seen(i) && i.getAttribute("aria-label") === words; })[0]; }
    function valueBox(words) { return qa(".sb-dialog .sh-value-edit").filter(function (i) { return seen(i) && i.getAttribute("aria-label") === words; })[0]; }
    function resetOf(words) { return qa(".sb-dialog .quiet-reset").filter(function (b) { return seen(b) && b.getAttribute("aria-label") === "Reset " + words; })[0]; }
    function covered() { return list(builder().FrontOnRows).filter(function (r) { return r.On; }).map(function (r) { return r.Label; }).join(", "); }
    function boxes() {
        return qa(".sb-dialog .sb-parts").filter(seen).reduce(function (all, p) {
            return all.concat(qa("input", p).filter(function (i) { return seen(i.closest(".ui-check")); }));
        }, []);
    }
    function colorOf(region) {
        var look = builder() && builder().Look, pair = look ? list(look.Colors).filter(function (p) { return p[0] === region; })[0] : null;
        return pair ? String(pair[1]).toUpperCase() : null;
    }
    // A number typed in its box, with the box not left yet.
    function typeOnly(input, text) {
        input.focus();
        input.value = text;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: text }));
    }
    // Types over what a box holds, as one who selects it all first does.
    async function retype(input, text, what) {
        input.focus();
        input.value = "";
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
        await B.typeLive(input, text, what);
    }

    function handFile(file) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            var input = this, dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    function painted(name, color, size) {
        var c = document.createElement("canvas");
        c.width = c.height = size;
        var g = c.getContext("2d");
        g.fillStyle = color;
        g.fillRect(0, 0, size, size);
        var bin = atob(c.toDataURL("image/png").split(",")[1]), b = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        return new File([b], name, { type: "image/png" });
    }

    // -- What is drawn --

    // A picture of the builder, 0 the front and 1 the back. A frame that is
    // still to come is drawn first.
    async function builderPicture(i) {
        await B.sleep(60);
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return pixels(canvas(i || 0));
    }
    function pixels(c) {
        var to = document.createElement("canvas");
        to.width = 240;
        to.height = Math.max(1, Math.round(240 * c.height / c.width));
        var g = to.getContext("2d", { willReadFrequently: true });
        g.drawImage(c, 0, 0, to.width, to.height);
        return g.getImageData(0, 0, to.width, to.height);
    }
    // The page's own picture: Reset View draws a frame, and the read comes
    // in the same frame after it, while the graphics card still holds it.
    function pagePicture() {
        return new Promise(function (done) {
            B.click(qa(".model-corner-tools button").filter(function (b) { return b.textContent === "Reset View"; })[0], "Reset View");
            requestAnimationFrame(function () { done(pixels(q(".pv-stage canvas"))); });
        });
    }
    function meanOf(px) {
        var d = px.data, sum = [0, 0, 0], n = 0;
        for (var i = 0; i < d.length; i += 4) {
            if (d[i + 3] < 250) continue;
            n++;
            for (var k = 0; k < 3; k++) sum[k] += d[i + k];
        }
        return n ? sum.map(function (v) { return v / n; }) : null;
    }
    function leads(rgb, k) { return rgb ? rgb[k] - Math.max(rgb[(k + 1) % 3], rgb[(k + 2) % 3]) : -1; }
    function gray(rgb) { return !!rgb && Math.max.apply(null, rgb) - Math.min.apply(null, rgb) < 12; }
    function differ(a, b) {
        var n = 0;
        for (var i = 0; i < a.data.length; i += 4)
            if (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2]) + Math.abs(a.data[i + 3] - b.data[i + 3]) > 24) n++;
        return n;
    }
    // Reads a picture until its mean color passes test.
    async function until(read, test, what) {
        var end = Date.now() + 20000, mean = null;
        for (;;) {
            mean = meanOf(await read());
            if (test(mean)) return mean;
            if (Date.now() > end) throw new Error(what + " is drawn in " + (mean ? mean.map(Math.round).join(", ") : "nothing"));
            await B.sleep(200);
        }
    }

    async function toController() {
        location.hash = "#/pad/1";
        var toggle = await B.waitFor(function () { return q(".pv-toggle"); }, 20000, "the 2D/3D button");
        if (M.root().Main.Settings.Use2DControllerView === true) {
            B.click(toggle, "the 2D/3D button");
            switched = true;
        }
        await B.waitFor(function () { return picker() && seen(more()); }, 30000, "the colorway menu's button");
    }
    // A person's press gives the button the focus, which a script's does not.
    async function choose(words) {
        more().focus({ preventScroll: true });
        B.click(more(), "the colorway menu's button");
        // The menu slides in, so its first entry is waited for in its place.
        await B.waitFor(function () {
            var e = q(".kit-menu .kit-menu-item"), r = e && e.getBoundingClientRect(), menu = e && e.closest(".kit-menu");
            return e && e.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)) && !(menu.getAnimations && menu.getAnimations().length);
        }, 8000, "the colorway menu");
        var it = qa(".kit-menu .kit-menu-item").filter(function (e) { return e.textContent === words; })[0];
        check(it && it.getAttribute("aria-disabled") !== "true", "the menu does not offer " + words);
        B.click(it, words);
    }
    async function openBuilder(words) {
        await choose(words);
        await B.waitFor(function () { return builder() && dialog(); }, 10000, "the builder");
        await B.waitFor(function () { return q(".sb-dialog .sb-stage.ready"); }, 30000, "the controller in the builder");
        await B.sleep(200);
    }
    async function closed() {
        await B.waitFor(function () { return !builder() && !dialog(); }, 8000, "the builder to close");
    }
    async function answer(d, words) {
        B.click(footButton(d, words), words);
        await B.waitFor(function () { return !notice(); }, 6000, "the question to go");
    }
    function sight(el) { el.scrollIntoView({ block: "center" }); }

    // The words of an empty color box in the languages with the longest ones
    // (ColorwayBuilder_AsIs in Xhosa, Sepedi, Pinyin and Cusco Quechua).
    function boxHolds(what) {
        var box = q(".tb-hex", rows()[0]), look = getComputedStyle(box), pen = document.createElement("canvas").getContext("2d");
        pen.font = look.fontWeight + " " + look.fontSize + " " + look.fontFamily;
        // Firefox leaves a box's padding out of its clientWidth.
        var room = box.offsetWidth - ["paddingLeft", "paddingRight", "borderLeftWidth", "borderRightWidth"].reduce(function (sum, k) { return sum + parseFloat(look[k]); }, 0);
        ["Njengoko kunjalo", "Bjalo ka ge e le", "B" + String.fromCharCode(0x01CE) + "och" + String.fromCharCode(0x00ED) + " yu" + String.fromCharCode(0x00E1) + "ny" + String.fromCharCode(0x00E0) + "ng", "Kasqanman hina"].forEach(function (words) {
            var wide = pen.measureText(words).width;
            check(room > 50 && wide <= room, what + " an empty color box has " + room + " for " + words + ", which takes " + wide.toFixed(1));
        });
    }

    async function test() {
        check(pad(), "the box has no first controller");
        await toController();
        for (var old = ours(); old.length; old = ours()) await remove(old[0]);
        // The controller's own look, so that a new one starts from no file.
        var own = shells().findIndex(function (c) { return c.IsOwn === true; });
        if (picker().selectedIndex !== own) {
            B.click(q(".model-corner-tools .model-colorway button.quiet-reset"), "the colorway's reset");
            await B.waitFor(function () { return picker().selectedIndex === own; }, 8000, "the controller's own look");
        }
        var before = shells().length;
        await testColors();
        await testPictures();
        await testLeaving(before);
        await testSaving();
        await testNarrow();
    }

    async function testColors() {
        await openBuilder(NEW);
        var d = builder(), name = field("Name"), title = q(".pr-dlg-title", dialog());
        check(title.textContent === "New Colorway" && q(".pr-dlg-subtitle", dialog()).textContent === d.Subtitle, "the builder is titled " + title.textContent);
        check(document.activeElement === name && name.value === "My Colorway" && name.selectionStart === 0 && name.selectionEnd === name.value.length, "the builder does not open on its name");
        check(rows().length === list(d.ColorRowsRows).length && rows().length > 10, rows().length + " color rows");
        check(!list(d.Look.Colors).length && rows().every(function (r) { return q(".tb-hex", r).value === "" && q(".tb-hex", r).placeholder === "As It Is"; }), "a new colorway has colors of its own");
        check(list(d.ColorRowsRows).every(function (r, i) { return r.Label === q(".pr-dlg-label", rows()[i]).textContent; }), "the rows' labels are not the box's");
        boxHolds("on a wide page");
        check(letters().map(function (l) { return l.textContent; }).join("") === "ABXY", "the letters read " + letters().map(function (l) { return l.textContent; }).join(""));
        await until(builderPicture, gray, "the new colorway");
        var plain = await builderPicture(), plainBack = await builderPicture(1);
        check(meanOf(plainBack) && differ(plain, plainBack) > 1000, "the two pictures show the same side");

        // One part.
        await B.typeLive(hex(0), "#1FA35C", "the shell's color");
        await B.waitFor(function () { return colorOf(1) === "#1FA35C"; }, 6000, "the shell's color in the look");
        var green = await until(builderPicture, function (c) { return leads(c, 1) > 12; }, "the controller with a green shell");
        out.notes.push("the controller with a green shell: " + green.map(Math.round).join(", "));
        check(getComputedStyle(q(".tb-chip", rows()[0])).backgroundColor === "rgb(31, 163, 92)", "the swatch is " + getComputedStyle(q(".tb-chip", rows()[0])).backgroundColor);
        B.click(q(".tb-swatch", rows()[0]), "the shell's swatch");
        var plate = await B.waitFor(function () { var p = q(".sb-dialog .tb-plate"); return seen(p) && p; }, 5000, "the color picker");
        check(rows()[0].nextElementSibling === plate, "the color picker does not stand under its row");
        var sv = q(".ui-color-sv", plate);
        sight(sv);
        await B.drag(sv, [[20, 20], [30, 10]], "the color picker's square");
        await B.waitFor(function () { return colorOf(1) && colorOf(1) !== "#1FA35C" && hex(0).value.toUpperCase() === colorOf(1); }, 6000, "the picked color in the look and in its box");
        B.click(q(".tb-swatch", rows()[0]), "the shell's swatch again");
        await B.waitFor(function () { return !seen(plate); }, 5000, "the color picker to close");
        B.click(q(".quiet-reset", rows()[0]), "the shell color's reset");
        await B.waitFor(function () { return colorOf(1) === null && hex(0).value === ""; }, 6000, "the shell's color to go");
        await until(builderPicture, gray, "the controller without a color");
        check(differ(await builderPicture(), plain) === 0, "the controller without a color is not as it was");

        // A row at the lower edge of what shows, whose picker opens under it.
        var body = dialog().querySelector(".pr-dlg-body"), low = rows()[Math.floor(rows().length / 2)];
        body.scrollTop += low.getBoundingClientRect().bottom - body.getBoundingClientRect().bottom + 2;
        await B.sleep(100);
        q(".tb-swatch", low).click();
        await B.waitFor(function () { return seen(plate) && low.nextElementSibling === plate; }, 5000, "the color picker under a row at the lower edge");
        await B.waitFor(function () {
            var all = body.getBoundingClientRect(), top = low.getBoundingClientRect().top, end = plate.getBoundingClientRect().bottom;
            return top >= all.top - 1 && (end <= all.bottom + 1 || Math.abs(top - all.top) <= 1);
        }, 3000, "the color picker at the lower edge to be scrolled into view").catch(function (e) {
            var all = body.getBoundingClientRect();
            throw new Error(e.message + ": the row at " + Math.round(low.getBoundingClientRect().top) + ", the picker to " + Math.round(plate.getBoundingClientRect().bottom) + " in " + Math.round(all.top) + " to " + Math.round(all.bottom));
        });
        B.click(q(".tb-swatch", low), "the row's swatch again");
        await B.waitFor(function () { return !seen(plate); }, 5000, "the color picker at the lower edge to close");

        // The button letters, all and one alone.
        var all = rows().length - 1, line = letters()[0].closest(".setting-row"), RED = "rgb(192, 48, 48)";
        function ground(i) { return getComputedStyle(letters()[i]).backgroundColor; }
        check(d.ColorRowsRows[all].Label === "Button Letters", "the last color row is " + d.ColorRowsRows[all].Label);
        await B.typeLive(hex(all), "#C03030", "the letters' color");
        await B.waitFor(function () { return [0, 1, 2, 3].every(function (i) { return ground(i) === RED; }); }, 6000, "the letters' color on all four");
        sight(line);
        B.click(letters()[1].closest("button"), "the letter B's swatch");
        await B.waitFor(function () { return seen(plate) && line.nextElementSibling === plate; }, 5000, "the color picker under the letters");
        sight(sv);
        await B.drag(sv, [[60, 20], [70, 10]], "the color picker's square for B");
        await B.waitFor(function () { return ground(1) !== RED; }, 6000, "the letter's own color");
        check([0, 2, 3].every(function (i) { return ground(i) === RED; }), "a color for B colors another letter");
        B.click(resetOf("Each Letter"), "the letters' reset");
        await B.waitFor(function () { return ground(1) === RED; }, 6000, "the letter's own color to go");
        B.click(letters()[1].closest("button"), "the letter B's swatch again");
        await B.waitFor(function () { return !seen(plate); }, 5000, "the color picker to close again");
        B.click(q(".quiet-reset", rows()[all]), "the letters color's reset");
        await B.waitFor(function () { return !list(builder().Look.Colors).length && hex(all).value === ""; }, 6000, "the letters' color to go");
        rec(87, "New Colorway opens the builder with the name selected and the controller drawn from the front and the back. A color typed for a part is painted on it at once, "
            + "the color picker under the row is scrolled into view and changes it, and the row's reset takes it off. A color for the button letters shows on all four, and one letter takes its own until the row's reset");

        // Turning.
        await until(builderPicture, gray, "the controller before it turns");
        plain = await builderPicture();
        plainBack = await builderPicture(1);
        var c = canvas(0), at = dialog().getBoundingClientRect();
        sight(c);
        var r = c.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouseDrag([[x, y], [x + 60, y], [x + 120, y + 10]]);
        await B.sleep(200);
        var turned = await builderPicture(), now = dialog().getBoundingClientRect();
        check(differ(turned, plain) > 300, "a drag turns nothing");
        check(differ(await builderPicture(1), plainBack) === 0, "a drag on the front's picture turned the back's");
        check(Math.abs(now.left - at.left) < 1 && Math.abs(now.top - at.top) < 1, "a drag on the controller moved the dialog");
        c.focus();
        await B.press(c, "ArrowLeft", "the controller");
        await B.sleep(100);
        check(differ(await builderPicture(), turned) > 100, "ArrowLeft turns nothing");
        await B.press(c, "Home", "the controller");
        await B.sleep(100);
        check(differ(await builderPicture(), plain) === 0, "Home does not put the front back");
        await B.press(c, "ArrowUp", "the controller");
        check(differ(await builderPicture(), plain) > 100, "ArrowUp turns nothing");
        c.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, cancelable: true }));
        check(differ(await builderPicture(), plain) === 0, "a double-click does not put the front back");
    }

    async function testPictures() {
        // Gloss.
        var gloss = slider("Gloss");
        sight(gloss);
        await B.slide(gloss, 60, "Gloss");
        await B.waitFor(function () { return Math.abs(builder().Look.Gloss - 0.6) < 0.001; }, 6000, "the gloss in the look");
        await B.typeThenLeave(valueBox("Gloss"), "45", "the gloss's value");
        await B.waitFor(function () { return Math.abs(builder().Look.Gloss - 0.45) < 0.001 && Number(gloss.value) === 45; }, 6000, "the typed gloss in the look");
        B.click(resetOf("Gloss"), "the gloss's reset");
        await B.waitFor(function () { return builder().Look.Gloss === 0 && Number(gloss.value) === 0; }, 6000, "the gloss to go back to 0");

        // A picture on the front.
        var front = byLabel("Front Picture, " + FROM), noFront = byLabel("Front Picture, No Picture");
        check(noFront.disabled && !boxes().length && !slider(SIZE), "a new colorway has a front picture");
        sight(front);
        handFile(painted("front.png", "#2C54D8", 64));
        B.click(front, "the front's From a File");
        await B.waitFor(function () { return builder().Look.Front; }, 10000, "the front picture in the look");
        var blue = await until(builderPicture, function (m) { return leads(m, 2) > 12; }, "the controller with a blue picture on its front");
        var shell = builder().ColorRowsRows[0].Label;
        check(!noFront.disabled && slider(SIZE) && covered() === shell, "the front picture covers " + covered());
        check(boxes().length === list(builder().FrontOnRows).length && boxes().filter(function (i) { return i.checked; }).length === 1 && boxes()[0].checked, "the check boxes are not the parts the picture covers");
        var heard = qa("input, button", slider(SIZE).closest('[role="group"]')).filter(seen).map(function (e) { return e.getAttribute("aria-label") || ""; }).filter(function (w) { return w.replace(/^Reset /, "").indexOf("Front Picture, ") !== 0; });
        check(!heard.length && valueBox(SIZE), "of the front picture's controls " + heard.length + " do not say so, the first " + JSON.stringify(heard[0]));
        sight(slider(SIZE));
        await B.slide(slider(SIZE), 30, "the picture's size");
        await until(builderPicture, function (m) { return leads(m, 2) < leads(blue, 2) / 2; }, "the controller with a small picture");
        B.click(resetOf(SIZE), "the size's reset");
        await B.waitFor(function () { return builder().FrontSize === 100 && Number(slider(SIZE).value) === 100; }, 6000, "the size to go back to 100");
        await until(builderPicture, function (m) { return Math.abs(leads(m, 2) - leads(blue, 2)) < 1; }, "the controller with the picture at its size again");
        sight(boxes()[0]);
        boxes()[0].closest(".ui-check").click();
        await B.waitFor(function () { return !covered() && !boxes()[0].checked; }, 6000, "the picture to leave the shell");
        await until(builderPicture, gray, "the controller whose picture lies on nothing");
        boxes()[2].closest(".ui-check").click();
        await B.waitFor(function () { return covered() === builder().FrontOnRows[2].Label; }, 6000, "the picture on another part");
        B.click(resetOf(COVERS), "the covered parts' reset");
        await B.waitFor(function () { return covered() === shell && boxes()[0].checked && !boxes()[2].checked; }, 6000, "the picture back on the shell alone");
        await until(builderPicture, function (m) { return leads(m, 2) > 12; }, "the controller with the picture back on the shell");
        await testReplaced();
        sight(noFront);
        B.click(noFront, "the front's No Picture");
        await B.waitFor(function () { return !builder().Look.Front && noFront.disabled && !boxes().length; }, 6000, "the front picture to go");
        check(document.activeElement === front, "the focus is lost with No Picture");

        // The full layout and its template.
        var layout = byLabel("Full Layout, " + FROM), noLayout = byLabel("Full Layout, No Picture");
        sight(layout);
        handFile(painted("layout.png", "#C03030", 64));
        B.click(layout, "the layout's From a File");
        await B.waitFor(function () { return builder().Look.Layout; }, 10000, "the layout picture in the look");
        await until(builderPicture, function (m) { return leads(m, 0) > 12; }, "the controller with a red layout");
        await B.waitFor(function () { var i = q(".sb-dialog .sb-layout img"); return seen(i) && i.complete && i.naturalWidth === 64; }, 6000, "the layout's own picture under its buttons");
        B.click(noLayout, "the layout's No Picture");
        await B.waitFor(function () { return !builder().Look.Layout && !seen(q(".sb-dialog .sb-layout")); }, 6000, "the layout picture to go");
        await until(builderPicture, gray, "the controller without a picture");
        var caught = [];
        HTMLAnchorElement.prototype.click = function () {
            if (!this.download) return ownLink.apply(this, arguments);
            caught.push({ name: this.download, url: this.getAttribute("href") });
        };
        B.click(qa(".sb-dialog .tb-sources button").filter(function (b) { return b.textContent === "Save Template" + DOTS; })[0], "Save Template");
        await B.waitFor(function () { return caught.length; }, 20000, "the template's link");
        HTMLAnchorElement.prototype.click = ownLink;
        var sheet = await createImageBitmap(await (await fetch(caught[0].url, { credentials: "same-origin" })).blob());
        check(caught.length === 1 && /^Xbox .*\.png$/.test(caught[0].name) && sheet.width >= 1024 && sheet.width === sheet.height, "the template is " + caught[0].name + ", " + sheet.width + " by " + sheet.height);
        out.notes.push("the template: " + caught[0].name + ", " + sheet.width + " by " + sheet.height);

        // A file that holds no picture.
        handFile(new File(["no picture"], "note.png", { type: "image/png" }));
        B.click(front, "the front's From a File");
        var n = await B.waitFor(notice, 10000, "a notice for a file that holds no picture");
        out.notes.push("a file that holds no picture: " + q(".pr-dlg-subtitle", n).textContent);
        check(qa(".pr-dlg-foot button", n).length === 1, "the notice has more than one button");
        await answer(n, qa(".pr-dlg-foot button", n)[0].textContent);
        check(builder() && !builder().Look.Front, "a file that holds no picture went on");
        rec(92, "in the builder a drag, the arrow keys, Home and a double-click turn a picture of the controller and put it back, and Gloss moves by its slider, by a typed value and by its reset. A picture from a file "
            + "lies on the front of the shell, its size and the parts it covers change and go back by their resets, a picture over the full layout goes on and off, and the template is saved as a PNG file");
    }

    // The box offers the pictures of the newest look alone. One the page asks
    // for too late, as over a slow network while a picture is moved, is not
    // there any more. The controller then keeps the look it has until the
    // newer one is painted.
    async function testReplaced() {
        var ownFetch = window.fetch, answerNow = null, least = Infinity, frames = 0, watching = true;
        window.fetch = function (url) {
            if (answerNow || String(url).indexOf("/shell-picture/") !== 0) return ownFetch.apply(window, arguments);
            return new Promise(function (done) { answerNow = function () { done(new Response("", { status: 404 })); }; });
        };
        function look() {
            if (!watching) return;
            least = Math.min(least, leads(meanOf(pixels(canvas(0))), 2));
            frames++;
            requestAnimationFrame(look);
        }
        try {
            M.set(builder(), "FrontSize", 95);
            await B.waitFor(function () { return answerNow; }, 10000, "the page to ask for the picture of a moved look");
            var late = builder().Look.Key;
            M.set(builder(), "FrontSize", 90);
            await B.waitFor(function () { return builder().Look.Key !== late; }, 10000, "the look after it");
            look();
            answerNow();
            await B.sleep(1500);
            watching = false;
            check(frames > 10 && least > 12, "over a look that was replaced before its picture came, the controller lost its picture: " + least.toFixed(1) + " in " + frames + " frames");
        } finally {
            watching = false;
            window.fetch = ownFetch;
        }
        M.set(builder(), "FrontSize", 100);
        await B.waitFor(function () { return builder().FrontSize === 100; }, 6000, "the picture's size to go back");
        await until(builderPicture, function (m) { return leads(m, 2) > 12; }, "the controller with the picture at its size after that");
        rec(60, "a look that is replaced before its picture has come is passed by: the controller keeps the picture it has until the newer look is painted");
    }

    async function testLeaving(before) {
        var name = field("Name"), n;
        sight(name);
        await retype(name, "  ", "the name");
        await B.waitFor(function () { return footButton(dialog(), SAVE).disabled && footButton(dialog(), SAVE_AS).disabled; }, 6000, "both saves to go off without a name");
        B.click(footButton(dialog(), "Cancel"), "Cancel");
        n = await B.waitFor(notice, 6000, "the question before changes are dropped");
        check(q(".pr-dlg-subtitle", n).textContent === "This colorway has changes that are not saved." && footButton(n, LEAVE), "the question reads " + q(".pr-dlg-subtitle", n).textContent);
        await answer(n, "Cancel");
        check(builder() && dialog() && name.value === "  ", "Cancel in the question closed the builder");
        await B.press(name, "Escape", "the name");
        n = await B.waitFor(notice, 6000, "the question after Escape");
        await answer(n, LEAVE);
        await closed();
        check(shells().length === before, "a colorway that was not saved is listed");
        await B.waitFor(function () { return document.activeElement === more(); }, 3000, "the focus back on the menu's button");

        // Save As.
        var picked = pickNow();
        await openBuilder(NEW);
        await retype(field("Name"), NAME, "the name");
        await retype(field("Author"), "PadForge", "the author");
        await retype(field("About"), "Made for a check.", "the words about it");
        await B.typeLive(hex(0), "#1FA35C", "the shell's color");
        await B.waitFor(function () { return colorOf(1) === "#1FA35C" && builder().NameBoxText === NAME && builder().AboutBoxText === "Made for a check."; }, 6000, "the colorway's values");
        B.click(footButton(dialog(), SAVE_AS), SAVE_AS);
        await B.waitFor(function () { return ours().length === 1; }, 10000, "the saved colorway in the box's list");
        await B.waitFor(function () { return q(".pr-dlg-title", dialog()).textContent === "Edit Colorway"; }, 6000, "the builder to go on as Edit Colorway");
        check(pickNow() === picked, "Save As picked " + pickNow());
        sight(valueBox("Gloss"));
        typeOnly(valueBox("Gloss"), "45");
        footButton(dialog(), "Cancel").click();
        n = await B.waitFor(notice, 6000, "the question for a number that is still typed");
        await answer(n, "Cancel");
        await B.waitFor(function () { return Math.abs(builder().Look.Gloss - 0.45) < 0.001; }, 6000, "the number still typed to give a gloss of 45 percent");
        B.click(resetOf("Gloss"), "the gloss's reset");
        await B.waitFor(function () { return builder().Look.Gloss === 0; }, 6000, "the gloss to go back to 0 before Cancel");
        B.click(footButton(dialog(), "Cancel"), "Cancel");
        await closed();
        check(!notice() && ours().length === 1, "Cancel asks with everything saved");
        rec(21, "neither save is on without a name. Cancel and Escape ask before changes are dropped, and the focus goes back to the menu's button. Save As lists the colorway, stays open on it as Edit Colorway and leaves the pad's pick, and Cancel then closes at once. A number that is still typed in its box counts");
    }

    async function testSaving() {
        // Edit Colorway.
        var saved = ours()[0];
        await B.comboPick(picker(), function (o) { return o.textContent === NAME; }, "the colorway picker");
        await B.waitFor(function () { return pickNow() === saved.Id; }, 6000, "the pad to pick the saved colorway");
        await until(pagePicture, function (m) { return leads(m, 1) > 12; }, "the controller in the saved colorway");
        await openBuilder(EDIT);
        check(document.activeElement === q(".tb-swatch", rows()[0]), "Edit Colorway does not open at the first color");
        check(field("Name").value === NAME && field("Author").value === "PadForge" && field("About").value === "Made for a check." && hex(0).value.toUpperCase() === "#1FA35C", "Edit Colorway does not open the file with its values");
        await retype(hex(0), "#2C54D8", "the shell's color");
        await B.waitFor(function () { return colorOf(1) === "#2C54D8"; }, 6000, "the new color");
        sight(valueBox("Gloss"));
        typeOnly(valueBox("Gloss"), "30");
        footButton(dialog(), SAVE).click();
        await closed();
        await B.waitFor(function () { return ours().length === 1 && ours()[0].Look.Key !== saved.Look.Key; }, 10000, "the changed colorway");
        check(Math.abs(ours()[0].Look.Gloss - 0.3) < 0.001, "the number still typed is saved as a gloss of " + ours()[0].Look.Gloss);
        check(ours()[0].Id === saved.Id && pickNow() === saved.Id, "the changed colorway has another place");
        await until(pagePicture, function (m) { return leads(m, 2) > 12; }, "the controller in the changed colorway");
        location.hash = "#/home";
        await B.waitFor(function () {
            return qa(".home-picture-art .home-still").some(function (img) {
                if (!img.complete || !img.naturalWidth) return false;
                var to = document.createElement("canvas");
                to.width = 200;
                to.height = Math.round(200 * img.naturalHeight / img.naturalWidth);
                var g = to.getContext("2d", { willReadFrequently: true });
                g.drawImage(img, 0, 0, to.width, to.height);
                return leads(meanOf(g.getImageData(0, 0, to.width, to.height)), 2) > 12;
            });
        }, 25000, "Home's card in the changed colorway");
        await toController();

        // Rename.
        await openBuilder(RENAME);
        var name = field("Name");
        check(document.activeElement === name && name.selectionStart === 0 && name.selectionEnd === NAME.length, "Rename does not open at the name");
        await retype(name, NAME + " Renamed", "the name");
        await B.waitFor(function () { return builder().NameBoxText === NAME + " Renamed"; }, 6000, "the new name");
        await B.press(name, "Enter", "the name");
        await closed();
        await B.waitFor(function () { return ours().length === 1 && ours()[0].Name === NAME + " Renamed" && B.comboShows(picker()) === NAME + " Renamed"; }, 8000, "the new name in the picker");
        check(ours()[0].Id === saved.Id, "the renamed colorway has another place");

        // A new one from the picked file.
        await openBuilder(NEW);
        check(field("Name").value === "My Colorway" && hex(0).value.toUpperCase() === "#2C54D8", "a new colorway does not start from the picked one's colors");
        check(field("Author").value === "" && field("About").value === "", "a new colorway starts with the words of the picked one's maker");
        await retype(field("Name"), SECOND, "the name");
        await B.waitFor(function () { return builder().NameBoxText === SECOND; }, 6000, "the second name");
        B.click(footButton(dialog(), SAVE), SAVE);
        await closed();
        await B.waitFor(function () { return ours().length === 2 && ours().some(function (c) { return c.Name === SECOND && c.Id === pickNow(); }); }, 10000, "the second colorway, picked");
        rec(64, "Edit Colorway opens at the first color with the file's name, author, line about it and colors. Save and Use keeps its id with the new color, picks it on the pad and draws the controller in it, which Home's card shows too. "
            + "Rename opens at the name, and Enter saves it. A new colorway starts from the picked file's colors without its maker's words, and Save and Use lists it and picks it");
    }

    async function testNarrow() {
        await B.viewSize(390, 844);
        narrow = true;
        await B.sleep(500);
        await openBuilder(EDIT);
        var f = dialog().getBoundingClientRect(), stage = q(".sb-dialog .sb-stage"), s = stage.getBoundingClientRect();
        check(f.left >= 0 && f.right <= innerWidth && f.top >= 0 && f.bottom <= innerHeight, "at 390 wide the dialog stands at " + [f.left, f.top, f.right, f.bottom].map(Math.round).join(", "));
        check(s.width > 300 && s.left >= f.left - 0.5 && s.right <= f.right + 0.5, "at 390 wide the pictures stand at " + Math.round(s.left) + " to " + Math.round(s.right));
        var past = qa(".sb-dialog .setting-row, .sb-dialog .setting-row > *, .sb-dialog .tb-sources > *, .sb-dialog .pr-dlg-foot button").filter(seen).filter(function (e) {
            var b = e.getBoundingClientRect();
            return b.width > 0 && (b.left < f.left - 0.5 || b.right > f.right + 0.5);
        });
        check(!past.length, "at 390 wide " + (past[0] && past[0].className) + " runs out of the dialog");
        boxHolds("at 390 wide");
        sight(rows()[rows().length - 1]);
        await B.sleep(300);
        var low = rows()[rows().length - 1].getBoundingClientRect(), top = stage.getBoundingClientRect();
        check(top.top >= f.top && low.top >= top.bottom - 1, "at 390 wide the pictures do not stay over the rows");
        B.click(footButton(dialog(), "Cancel"), "Cancel");
        await closed();
        await B.viewSize();
        narrow = false;
    }

    async function remove(item) {
        M.invoke(pad(), "RemoveShell_Click", { family: "XboxSeries", id: item.Id });
        var d = await B.waitFor(notice, 6000, "the question before the run's colorway goes");
        B.click(footButton(d, "Delete"), "Delete");
        await B.waitFor(function () { return !ours().some(function (i) { return i.Id === item.Id; }) && !notice(); }, 6000, "the run's colorway to go");
    }

    try {
        if (!B || !M || !S || !M3) throw new Error("the kit, the page's model, the shell or the 3D view is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && r.Shells && Array.isArray(r.Main.NavControllerItems) && pad(); }, 20000, "the graph");
        await test();
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        HTMLAnchorElement.prototype.click = ownLink;
        try {
            if (narrow) await B.viewSize();
            if (notice()) B.click(qa(".pr-dlg-foot button", notice())[0], "a notice left open");
            await B.waitFor(function () { return !notice(); }, 6000, "the notice left open to go");
            if (builder()) M.invoke(builder(), "Cancel");
            await B.waitFor(function () { return !builder() || notice(); }, 6000, "the builder to close");
            if (notice()) await answer(notice(), LEAVE);
            await B.waitFor(function () { return !builder(); }, 6000, "the builder to close");
            for (var left = ours(); left.length; left = ours()) await remove(left[0]);
            if (switched) M.set(M.root().Main.Settings, "Use2DControllerView", true);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
