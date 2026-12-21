// Clicks the macro editor's picture steps (pages/pad-macro-actions.js,
// pictureStep): Show Dreamcast Screen (PadPage.xaml 14901-14940) and Show
// Keyboard Screen (15036-15076), on a box. The run makes an Xbox controller
// with no device, makes a sound macro with New Sound Macro's command
// (PadViewModel.cs 7365-7380) as play-sound.js does, turns its step into
// each picture step in turn and reads each change back on a fresh
// connection. The computer's file picker is stood in for: the page gets
// the run's own files when it opens one. What it checks:
// - Frame Time and Repeat Count write the step, and their resets put back
//   a second and once for Show Dreamcast Screen, and a second and once for
//   Show Keyboard Screen (SettingResetCommands.cs 2052-2066 and 2093-2107).
// - Add Picture... with a VMU Animator .lcd file adds its picture, drawn
//   in the VMU's two colors, two at once add both, and with nine more the
//   step takes eight in all, after which Add Picture... rests
//   (CanAddDreamcastFrame). A PNG and a BMP of 48 by 32 black and white
//   pixels, picked together, add the frames their pixels make
//   (DreamcastScreenService.cs 555-603). A .png that holds no picture adds
//   none, and PadForge's handler writes its import-failed line to the
//   status line.
// - A picture's button takes that picture away, and Pictures' reset takes
//   them all.
// - Show Keyboard Screen: a PNG, a BMP and a JPEG of 160 by 43 black and
//   white pixels each add a PNG of the screen's size with the same pixels
//   (KeyboardScreenService.cs 1301-1331), drawn as the monochrome screen
//   draws it. A file that holds no picture adds none and writes the same
//   line. A picture's button sends RemoveKeyboardScreenFrame_Click, and the
//   box takes that picture away, with an entry that is no picture, which
//   the remove does not count and does not keep (MacroItem.cs 5366-5377).
//   Pictures' reset takes the rest away.
// The run removes its macro and its controller at the end, whatever
// happened before. Copy the box's settings first and put them back after.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, macroId = null, stepId = null;
    var ownClick = HTMLInputElement.prototype.click, lastAccept = null;
    var HAND = String.fromCharCode(0x2026);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        pictures: "Pictures", // 4855
        add: "Add Picture" + HAND, // 4856
        remove: "Remove Picture", // 4857
        frameTime: "Frame Time", // 4858
        repeat: "Repeat Count", // 4859
        failed: "That file holds no picture PadForge can read." // 1622
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function step() { return M.byId(stepId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function pf(line) { return document.querySelector('.macro-actions-step.picked [data-pf="' + line + '"]'); }
    function pfAll(line) { return Array.prototype.slice.call(document.querySelectorAll('.macro-actions-step.picked [data-pf="' + line + '"]')); }
    function frames(prop) { var v = step()[prop]; return typeof v === "string" && v ? v.split(",") : []; }
    async function holds(prop, value, what) {
        await B.waitFor(function () { var s = step(); return s && s[prop] === value; }, 8000, what);
        var f = await B.fresh();
        var got = f.get(stepId, prop);
        if (got !== value) throw new Error("a fresh connection reads " + what + " otherwise");
    }
    // The page's file picker gets these files when it opens.
    function handFiles(files) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownClick;
            lastAccept = this.accept;
            var input = this, dt = new DataTransfer();
            files.forEach(function (f) { dt.items.add(f); });
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    // A VMU Animator .lcd file whose one frame has the pixels in dark set,
    // each by its place in the frame (BlissBoxScreen.FromLcd: the pixels a
    // byte each from offset 20, dark at 0x08).
    function lcd(name, dark) {
        var b = new Uint8Array(20 + 48 * 32);
        dark.forEach(function (p) { b[20 + p] = 0x08; });
        return new File([b], name, { type: "application/octet-stream" });
    }
    // The frame FromLcd makes of those pixels, in base64.
    function frameOf(dark) {
        var bytes = new Uint8Array(192);
        dark.forEach(function (p) { bytes[p >> 3] |= 0x80 >> (p & 7); });
        var s = "";
        for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
        return btoa(s);
    }
    // A white picture of w by h with the places in dark black, as the
    // browser writes it in type, or as a BMP of 24 bits a pixel, its rows
    // from the bottom up.
    function drawn(w, h, dark) {
        var c = document.createElement("canvas");
        c.width = w;
        c.height = h;
        var g = c.getContext("2d");
        g.fillStyle = "#FFFFFF";
        g.fillRect(0, 0, w, h);
        g.fillStyle = "#000000";
        dark.forEach(function (p) { g.fillRect(p % w, Math.floor(p / w), 1, 1); });
        return c;
    }
    function fileOf(name, w, h, dark, type) {
        var bin = atob(drawn(w, h, dark).toDataURL(type, 1).split(",")[1]), b = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
        return new File([b], name, { type: type });
    }
    function bmpFile(name, w, h, dark) {
        var row = (w * 3 + 3) & ~3, b = new Uint8Array(54 + row * h), d = new DataView(b.buffer);
        b[0] = 0x42;
        b[1] = 0x4D;
        d.setUint32(2, b.length, true);
        d.setUint32(10, 54, true);
        d.setUint32(14, 40, true);
        d.setInt32(18, w, true);
        d.setInt32(22, h, true);
        d.setUint16(26, 1, true);
        d.setUint16(28, 24, true);
        d.setUint32(34, row * h, true);
        b.fill(255, 54);
        dark.forEach(function (p) {
            var at = 54 + (h - 1 - Math.floor(p / w)) * row + (p % w) * 3;
            b[at] = b[at + 1] = b[at + 2] = 0;
        });
        return new File([b], name, { type: "image/bmp" });
    }
    function brokenFile(name) { return new File([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], name, { type: "image/png" }); }
    // The places of blocks of eight by eight pixels set by each other, which
    // a JPEG keeps whole.
    function blocks(w, h) {
        var dark = [];
        for (var y = 0; y < h; y++)
            for (var x = 0; x < w; x++)
                if (((x >> 3) + (y >> 3)) % 3 === 0) dark.push(y * w + x);
        return dark;
    }
    // The dark places of a frame the box keeps, with its size, and how many
    // of its pixels are neither black nor white.
    async function framePixels(frame) {
        var img = new Image();
        img.src = "data:image/png;base64," + frame;
        await img.decode();
        var c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        var g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        var d = g.getImageData(0, 0, c.width, c.height).data, dark = [], other = 0;
        for (var i = 0; i < d.length; i += 4) {
            var v = d[i];
            if (d[i + 3] !== 255 || d[i + 1] !== v || d[i + 2] !== v || (v !== 0 && v !== 255)) other++;
            else if (v === 0) dark.push(i / 4);
        }
        return { width: c.width, height: c.height, dark: dark, other: other };
    }
    async function sameFrame(frame, dark, what) {
        var got = await framePixels(frame);
        if (got.width !== 160 || got.height !== 43) throw new Error(what + "'s picture is " + got.width + " by " + got.height);
        if (got.other) throw new Error(what + "'s picture has " + got.other + " pixels that are neither black nor white");
        var want = dark.slice().sort(function (a, b) { return a - b; });
        if (got.dark.length !== want.length || got.dark.some(function (p, i) { return p !== want[i]; }))
            throw new Error(what + "'s dark pixels are not the file's: " + got.dark.length + " for " + want.length);
    }
    function pixel(canvas, x, y) {
        var d = canvas.getContext("2d").getImageData(x, y, 1, 1).data;
        return [d[0], d[1], d[2]].join(",");
    }
    function status() { var r = M.root(); return r && r.Main ? r.Main.StatusText : null; }
    async function addFiles(line, files, what) {
        handFiles(files);
        B.click(pf(line), what);
    }
    async function rows(o) {
        await B.typeThenLeave(pf(o.ms), String(o.msValue), "Frame Time's box");
        await holds(o.msProp, o.msValue, "Frame Time " + o.msValue);
        B.click(pf(o.msReset), "Frame Time's reset");
        await holds(o.msProp, 1000, "Frame Time put back");
        await B.typeThenLeave(pf(o.repeat), String(o.repeatValue), "Repeat Count's box");
        await holds(o.repeatProp, o.repeatValue, "Repeat Count " + o.repeatValue);
        B.click(pf(o.repeatReset), "Repeat Count's reset");
        await holds(o.repeatProp, 1, "Repeat Count put back");
        rec(o.ms, "Frame Time writes a typed " + o.msValue + " ms to " + o.msProp + ". Read on a fresh connection");
        rec(o.msReset, "Frame Time's reset puts " + o.msProp + " back to 1000. Read on a fresh connection");
        rec(o.repeat, "Repeat Count writes a typed " + o.repeatValue + " to " + o.repeatProp + ". Read on a fresh connection");
        rec(o.repeatReset, "Repeat Count's reset puts " + o.repeatProp + " back to 1. Read on a fresh connection");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems);
        }, 20000, "the graph's controllers");
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        function mine() { return S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return before.indexOf(p) < 0; }); }

        B.step("making the controller and the macro");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return mine().length === 1; }, 10000, "the controller in the sidebar");
        made = mine();
        var pi = made[0];
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && Array.isArray(p.Macros) && p; }, 15000, "the controller's pad");
        padId = pad.$id;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        M.invoke(pad, "AddSoundMacroCommand");
        var macro = await B.waitFor(function () {
            var p = P(), m = p && list(p.Macros)[0];
            return m && list(m.Actions).length === 1 && p.SelectedConfigTab === 1 && m;
        }, 10000, "the macro under Macros & Menus");
        macroId = macro.$id;
        stepId = list(macro.Actions)[0].$id;
        M.set(macro, "SelectedAction", step());

        // -- Show Dreamcast Screen --
        B.step("Show Dreamcast Screen");
        M.set(step(), "Type", "ShowDreamcastScreen");
        await B.waitFor(function () { return shown(pf(14905)); }, 10000, "the Show Dreamcast Screen step's fields");
        var part = pf(14905).closest(".stack-panel");
        var labels = Array.prototype.slice.call(part.querySelectorAll(".row-option-label")).map(function (l) { return l.textContent; });
        if (JSON.stringify(labels) !== JSON.stringify([W.pictures, W.frameTime, W.repeat])) throw new Error("the labels read " + JSON.stringify(labels));
        if (pf(14905).textContent !== W.add) throw new Error("Add Picture reads " + pf(14905).textContent);
        await rows({ ms: 14928, msReset: 14930, msProp: "DreamcastFrameMs", msValue: 2500,
            repeat: 14934, repeatReset: 14935, repeatProp: "DreamcastRepeat", repeatValue: 3 });

        await addFiles(14905, [lcd("one.lcd", [0])], "Add Picture");
        await holds("DreamcastFrames", frameOf([0]), "one picture");
        if (lastAccept !== ".png,.bmp,.lcd,.vms") throw new Error("the picker offers " + lastAccept);
        var pic = await B.waitFor(function () { var b = pfAll(14918); return b.length === 1 && b[0]; }, 4000, "the picture's button");
        var canvas = pic.querySelector("canvas");
        if (pic.title !== W.remove || pixel(canvas, 0, 0) !== "31,42,28" || pixel(canvas, 1, 0) !== "191,208,180")
            throw new Error("the picture is drawn " + pixel(canvas, 0, 0) + " and " + pixel(canvas, 1, 0));
        if (Math.round(canvas.getBoundingClientRect().width) !== 96) throw new Error("the picture is " + canvas.getBoundingClientRect().width + " wide");
        await addFiles(14905, [lcd("two.lcd", [1]), lcd("three.lcd", [2])], "Add Picture");
        await holds("DreamcastFrames", [frameOf([0]), frameOf([1]), frameOf([2])].join(","), "three pictures");
        var checks = blocks(48, 32), marks = [0, 47, 100, 48 * 31, 48 * 32 - 1];
        await addFiles(14905, [fileOf("four.png", 48, 32, checks, "image/png"), bmpFile("five.bmp", 48, 32, marks)], "Add Picture");
        await holds("DreamcastFrames", [frameOf([0]), frameOf([1]), frameOf([2]), frameOf(checks), frameOf(marks)].join(","), "a PNG's and a BMP's pictures");
        M.set(M.root().Main, "StatusText", "");
        await addFiles(14905, [brokenFile("six.png")], "Add Picture");
        await B.waitFor(function () { return status() === W.failed; }, 8000, "the import-failed line");
        if (frames("DreamcastFrames").length !== 5) throw new Error("a file that holds no picture added one");
        rec(14905, "Add Picture... offers .png, .bmp, .lcd and .vms, adds a VMU Animator .lcd file's picture, two at once in their "
            + "order, a PNG's and a BMP's pixel for pixel, and with a .png that holds no picture adds none and writes PadForge's "
            + "import-failed line. Read on a fresh connection");
        B.click(pfAll(14918)[0], "the first picture's button");
        await holds("DreamcastFrames", [frameOf([1]), frameOf([2]), frameOf(checks), frameOf(marks)].join(","), "the first picture gone");
        await B.waitFor(function () { return pfAll(14918).length === 4; }, 4000, "four pictures drawn");
        rec(14918, "a picture is drawn 96 by 64 in the VMU's two colors, named Remove Picture, and its button takes it away. Read on a fresh connection");
        B.click(pf(14908), "Pictures' reset");
        await holds("DreamcastFrames", "", "no pictures");
        await B.waitFor(function () { return pfAll(14918).length === 0; }, 4000, "the pictures gone");
        var nine = [];
        for (var n = 0; n < 9; n++) nine.push(lcd("f" + n + ".lcd", [n]));
        await addFiles(14905, nine, "Add Picture");
        await B.waitFor(function () { return frames("DreamcastFrames").length === 8; }, 8000, "eight pictures");
        await B.waitFor(function () { return pf(14905).disabled; }, 4000, "Add Picture to rest");
        if (step().CanAddDreamcastFrame !== false) throw new Error("the step can add a ninth picture");
        B.click(pf(14908), "Pictures' reset");
        await holds("DreamcastFrames", "", "no pictures");
        await B.waitFor(function () { return !pf(14905).disabled; }, 4000, "Add Picture to take presses");
        rec(14908, "Pictures' reset takes every picture away, and Add Picture... rests at eight pictures and takes presses again after it. Read on a fresh connection");

        // -- Show Keyboard Screen --
        B.step("Show Keyboard Screen");
        M.set(step(), "Type", "ShowKeyboardScreen");
        await B.waitFor(function () { return shown(pf(15040)); }, 10000, "the Show Keyboard Screen step's fields");
        await rows({ ms: 15063, msReset: 15065, msProp: "ScreenFrameMs", msValue: 250,
            repeat: 15069, repeatReset: 15070, repeatProp: "ScreenRepeat", repeatValue: 0 });
        var screen = blocks(160, 43), dots = [0, 159, 160 * 42, 160 * 43 - 1, 1000];
        await addFiles(15040, [fileOf("one.png", 160, 43, screen, "image/png"), bmpFile("two.bmp", 160, 43, dots),
            fileOf("three.jpg", 160, 43, screen, "image/jpeg")], "Add Picture");
        await B.waitFor(function () { return frames("ScreenFrames").length === 3; }, 8000, "three pictures on the step");
        if (lastAccept !== ".png,.jpg,.jpeg,.bmp,.gif") throw new Error("the picker offers " + lastAccept);
        var three = frames("ScreenFrames");
        await holds("ScreenFrames", three.join(","), "three pictures");
        await sameFrame(three[0], screen, "the PNG");
        await sameFrame(three[1], dots, "the BMP");
        await sameFrame(three[2], screen, "the JPEG");
        M.set(M.root().Main, "StatusText", "");
        await addFiles(15040, [brokenFile("four.png")], "Add Picture");
        await B.waitFor(function () { return status() === W.failed; }, 8000, "the import-failed line");
        if (frames("ScreenFrames").length !== 3) throw new Error("a file that holds no picture added one");
        rec(15040, "Add Picture... offers .png, .jpg, .jpeg, .bmp and .gif, and a PNG, a BMP and a JPEG of the screen's size each add a PNG "
            + "with the file's pixels, in their order. A file that holds no picture adds none and writes PadForge's import-failed line. "
            + "Read on a fresh connection");
        var kpic = await B.waitFor(function () {
            var b = pfAll(15053), c = b.length === 3 && b[1].querySelector("canvas");
            return c && c.width === 160 && c;
        }, 4000, "the three pictures drawn");
        if (pixel(kpic, 0, 0) !== "31,42,28" || pixel(kpic, 1, 0) !== "191,208,180")
            throw new Error("the picture is drawn " + pixel(kpic, 0, 0) + " and " + pixel(kpic, 1, 0));
        // An entry that is not base64 is no picture, so the first button is
        // the picture's after it, and the remove drops the entry with it
        // (MacroItem.cs 5366-5377).
        M.set(step(), "ScreenFrames", "%%%," + three.join(","));
        await holds("ScreenFrames", "%%%," + three.join(","), "an entry that is no picture before the pictures");
        await B.waitFor(function () { return pfAll(15053).length === 3; }, 4000, "three pictures drawn");
        var heard = B.asks(["RemoveKeyboardScreenFrame_Click"]);
        try {
            B.click(pfAll(15053)[0], "the first picture's button");
            await holds("ScreenFrames", [three[1], three[2]].join(","), "the first picture and the entry that is none gone");
        } finally {
            heard.stop();
        }
        if (heard.got.length !== 1 || heard.got[0].id !== padId || !heard.got[0].arg || heard.got[0].arg.index !== 0)
            throw new Error("the picture's button sent " + heard.got.length + " calls");
        await B.waitFor(function () { return pfAll(15053).length === 2; }, 4000, "two pictures drawn");
        rec(15053, "a picture is drawn 160 by 43 in the LCD's colors, and its button takes it away with an entry that is no picture. Read on a fresh connection");
        B.click(pf(15043), "Pictures' reset");
        await holds("ScreenFrames", "", "no pictures");
        rec(15043, "Pictures' reset takes the step's pictures away. Read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var q = 0; q < left.length; q++) {
                var i2 = left[q];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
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
