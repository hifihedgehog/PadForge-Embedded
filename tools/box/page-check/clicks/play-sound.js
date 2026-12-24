// Clicks the Play Sound step (pages/pad-macro-actions.js, PadPage.xaml
// 15569-15596) and Pick a Sound (pages/pad-pick-sound.js,
// PickSoundDialog.xaml) on a box. The run makes an Xbox controller with no
// device, as Add a Controller's tiles make one (MainWindow.xaml.cs
// 6264-6281 at bb59658c8), makes a sound macro with New Sound Macro's command
// (PadViewModel.cs 7365-7380), picks its Play Sound step and reads each
// change back on a fresh connection. The computer's file picker is stood
// in for: the page gets the run's own files when it opens one, or a
// cancel. What it checks:
// - The step's words, the file box 260 wide and the Volume slider 180.
// - Sound File, Volume and Loop Until Stopped write the step and their
//   resets put each back. Volume's setter keeps it to 0 through 100.
// - Preview sends PreviewSoundFile_Click once with the step and its kept
//   file, between two calls the box does not have, BoxPlaySoundBefore
//   and BoxPlaySoundAfter, and Pick a Sound's Play the same way. The
//   box logs each kind of exception at each site once per start
//   (BoxCore.cs, Note), so after a restart the log shows the first decode
//   between the two refusals around it: Preview's, or with playFirst set
//   in window.__boxClick, Play's, whose Preview then runs at the end.
// - Browse... with no package holding a sound opens the file picker,
//   which offers the dialog's first kinds, and its file becomes the
//   step's, kept in the box's "kept" folder. The same file again keeps the
//   one copy. A file of another kind is kept nowhere and changes nothing,
//   and so do a file named as a package that is none and a canceled
//   picker. A package with one sound registers, and its sound becomes the
//   step's.
// - Browse... and Preview with another pad's step, and Browse... with the
//   device's settings, open no window and change no step, and a call on
//   a window already closed changes nothing.
// - Browse... with a package's sound opens Pick a Sound and no picker:
//   its words, rows and the picked row, Play, Cancel, Escape, a picked
//   row's Use Sound, Enter, a double click on a row and one on Play, the
//   search by typed letters, and Browse Files with a loose file, with a
//   package of two sounds, which opens the window again for its sounds
//   without Browse Files, and with the picker canceled.
// The run removes its macro, its packages from the registry and its
// controller at the end, whatever happened before. The sounds it posts go
// with the box's next start (model/PageRoot.Packages.cs, SweepKept), and the
// packages stay beside the box's program for the run's operator to delete.
// Run it on the board with the settings copied first and put back after,
// where the box lists no controller and no sound package.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    // The words the box serves for a key of PadForge's (data/words.js): the
    // box's own where PlatformWords.cs gives them, PadForge's otherwise.
    function served(key, english) {
        var w = window.BoxStrings && window.BoxStrings.words && window.BoxStrings.words[key];
        return w ? w[1] : english;
    }
    var out = B.result("Views/PadPage.xaml");
    var DLG = "Views/PickSoundDialog.xaml";
    var startHash = location.hash, made = [], focused = false, padId = null, macroId = null, stepId = null, otherPads = [];
    var ownClick = HTMLInputElement.prototype.click, pickerOpened = 0, lastAccept = null;
    var HAND = String.fromCharCode(0x2026), APOS = String.fromCharCode(0x2019);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        file: "Sound File", // 4353
        browse: "Browse" + HAND, // 4354
        preview: "Preview", // 4355
        volume: "Volume", // 4356
        loop: "Loop Until Stopped", // 4357
        loopTip: "Repeat the sound until a Stop Sounds action runs, or for While Held / Until Released macros, until the trigger is released", // 4358
        title: "Pick a Sound", // 4539
        subtitle: served("PickSound_Subtitle", "The sound plays through the controller" + APOS + "s speaker, or the PC" + APOS + "s when it has none."), // 4540
        use: "Use Sound", // 4541
        browseFiles: "Browse Files" + HAND, // 4538
        cancel: "Cancel", // 63
        play: "Play {0}" // 4542
    };
    var ACCEPT = ".wav,.mp3,.m4a,.aac,.wma,.flac,.pfsounds,.ogg";
    var ONE = "PageCheckOne", TWO = "PageCheckTwo";

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function recDlg(l, check) { out.records.push({ file: DLG, line: l, check: check }); }
    function P() { return M.byId(padId); }
    function step() { return M.byId(stepId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function pf(line) { return document.querySelector('.macro-actions-step.picked [data-pf="' + line + '"]'); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // A double click: a real press, then the second press of a double
    // click as the browser counts it, as copy-from.js raises it, and the
    // click its release raises.
    async function doubleClick(el, what) {
        await realClick(el, what);
        el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, button: 0, buttons: 1, detail: 2 }));
        el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true, cancelable: true, button: 0, detail: 2 }));
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, detail: 2 }));
        await B.sleep(0);
    }
    function key(el, k) {
        var o = { key: k, bubbles: true, cancelable: true, composed: true };
        el.dispatchEvent(new KeyboardEvent("keydown", o));
        el.dispatchEvent(new KeyboardEvent("keyup", o));
    }
    // The step's member on the page's model and on a fresh connection.
    async function stepIs(prop, test, what) {
        await B.waitFor(function () { var s = step(); return s && test(s[prop]); }, 8000, what);
        var f = await B.fresh();
        if (!test(f.get(stepId, prop))) throw new Error(what + ": a fresh connection reads otherwise");
    }
    function is(v) { return function (x) { return x === v; }; }
    function endsWith(tail) { return function (x) { return typeof x === "string" && x.charAt(0) === "/" && x.slice(-tail.length) === tail; }; }

    // The page's file picker gets these files when it opens, or a cancel.
    function handFiles(files) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            pickerOpened++;
            lastAccept = this.accept;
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
    // A WAV of 8 silent samples, or with tone set in window.__boxClick a
    // quarter second of a 440 Hz tone at half scale, for a run that listens
    // on the box's sound output for what Preview and Play play.
    function wav() {
        var n = args.tone ? 2000 : 8;
        var b = new Uint8Array(44 + 2 * n), d = new DataView(b.buffer);
        [82, 73, 70, 70].forEach(function (c, i) { b[i] = c; });
        d.setUint32(4, 36 + 2 * n, true);
        [87, 65, 86, 69, 102, 109, 116, 32].forEach(function (c, i) { b[8 + i] = c; });
        d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
        d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
        [100, 97, 116, 97].forEach(function (c, i) { b[36 + i] = c; });
        d.setUint32(40, 2 * n, true);
        for (var i = 0; args.tone && i < n; i++) d.setInt16(44 + 2 * i, Math.round(16384 * Math.sin(2 * Math.PI * 440 * i / 8000)), true);
        return b;
    }
    // A zip of stored entries, as a package: [[name, bytes], ...].
    var CRC = (function () {
        var t = new Uint32Array(256);
        for (var n = 0; n < 256; n++) {
            var c = n;
            for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
            t[n] = c >>> 0;
        }
        return t;
    })();
    function crc32(b) {
        var c = 0xFFFFFFFF;
        for (var i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
        return (c ^ 0xFFFFFFFF) >>> 0;
    }
    function zip(entries) {
        var parts = [], central = [], at = 0;
        entries.forEach(function (e) {
            var name = new TextEncoder().encode(e[0]), data = e[1], crc = crc32(data);
            var head = new Uint8Array(30 + name.length), d = new DataView(head.buffer);
            d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(12, 0x21, true);
            d.setUint32(14, crc, true); d.setUint32(18, data.length, true); d.setUint32(22, data.length, true);
            d.setUint16(26, name.length, true); head.set(name, 30);
            var cd = new Uint8Array(46 + name.length), c = new DataView(cd.buffer);
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(14, 0x21, true);
            c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
            c.setUint16(28, name.length, true); c.setUint32(42, at, true); cd.set(name, 46);
            parts.push(head, data);
            central.push(cd);
            at += head.length + data.length;
        });
        var size = central.reduce(function (s, x) { return s + x.length; }, 0);
        var end = new Uint8Array(22), v = new DataView(end.buffer);
        v.setUint32(0, 0x06054b50, true); v.setUint16(8, entries.length, true); v.setUint16(10, entries.length, true);
        v.setUint32(12, size, true); v.setUint32(16, at, true);
        return new Blob(parts.concat(central, [end]));
    }

    // Preview with the step's kept file: PreviewSoundFile_Click once with
    // the step, between two calls the box does not have, whose refusals the
    // box's log shows around the decode's exception when this is the
    // process's first decode (BoxCore.cs, Note, logs each kind and site
    // once). The log is read after the run.
    async function previewCheck() {
        B.step("Preview");
        if (!step().SoundFilePath) throw new Error("Preview would run with no file");
        M.invoke(P(), "BoxPlaySoundBefore");
        var heard = B.asks(["PreviewSoundFile_Click"]);
        await realClick(pf(15578), "Preview");
        await B.waitFor(function () { return heard.got.length === 1; }, 4000, "Preview's call");
        await B.sleep(2000);
        heard.stop();
        M.invoke(P(), "BoxPlaySoundAfter");
        if (heard.got.length !== 1 || !heard.got[0].arg || heard.got[0].arg.$ref !== stepId) throw new Error("Preview sent " + heard.got.length + " calls");
        out.notes.push("Preview sent PreviewSoundFile_Click once with the step's file set, between BoxPlaySoundBefore and BoxPlaySoundAfter");
        rec(15578, "Preview sends PreviewSoundFile_Click once with the step and its kept file, which the box runs on the pad's "
            + "page (PadPage.xaml.cs 3218-3226)");
    }

    // -- Pick a Sound --
    // The window's frame (pages/profiles.js, dialogWindow), which carries
    // the window's class.
    function win() { var w = document.querySelector(".pr-dialog.ps-dialog"); return w && shown(w) ? w : null; }
    function rowsText(w) {
        return all(w, ".ps-row").map(function (r) {
            return [one(r, ".ps-name", "a row's name").textContent, one(r, ".ps-package", "a row's package").textContent,
                one(r, ".ps-play", "a row's Play").title].join("/");
        }).join("|");
    }
    function pickedIndex(w) {
        var rows = all(w, ".ps-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].getAttribute("aria-selected") === "true") return i;
        return -1;
    }
    async function opened(what) {
        try {
            await B.waitFor(function () { return P().PickSoundDialog && win(); }, 8000, what);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": the pad holds a window " + !!P().PickSoundDialog
                + ", the page draws one " + !!document.querySelector(".pr-dialog.ps-dialog"));
        }
        var w = win();
        await B.sleep(150);
        return w;
    }
    async function closed(what) {
        await B.waitFor(function () { return !P().PickSoundDialog && !win(); }, 8000, what);
        var f = await B.fresh();
        if (f.get(padId, "PickSoundDialog")) throw new Error(what + ": a fresh connection still sees the window");
    }
    async function browseToWindow(what) {
        var before = pickerOpened;
        await realClick(pf(15576), "Browse" + HAND);
        var w = await opened(what);
        if (pickerOpened !== before) throw new Error(what + ": the file picker opened as well");
        return w;
    }
    function footButtons(w) {
        return all(w, ".pr-dlg-foot > button").filter(shown).map(function (b) { return b.textContent; }).join("|");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && Array.isArray(r.SoundPackages) && r.PackageSoundsOffered !== undefined;
        }, 20000, "the graph's controllers and the sound packages");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        if (list(M.root().SoundPackages).length || M.root().PackageSoundsOffered !== false)
            throw new Error("the box lists " + list(M.root().SoundPackages).length + " sound packages at the start: run this where it lists none");

        B.step("making the controller and the sound macro");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () { var p = S.padOf(pi); return p && Array.isArray(p.Macros) && p; }, 15000, "the controller's pad");
        padId = pad.$id;
        if (list(pad.Macros).length) throw new Error("the new slot holds " + list(pad.Macros).length + " macros");
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        M.invoke(pad, "AddSoundMacroCommand");
        var macro = await B.waitFor(function () {
            var p = P(), m = p && list(p.Macros)[0];
            return m && list(m.Actions).length === 1 && list(m.Actions)[0].Type === "PlaySound" && p.SelectedConfigTab === 1 && m;
        }, 10000, "the sound macro under Macros & Menus");
        macroId = macro.$id;
        stepId = list(macro.Actions)[0].$id;
        M.set(macro, "SelectedAction", step());
        await B.waitFor(function () { return shown(pf(15573)); }, 10000, "the Play Sound step's fields");

        // -- The step's words and sizes --
        B.step("the step's words");
        var part = pf(15573).closest(".stack-panel");
        var labels = all(part, ".row-option-label").map(function (l) { return l.textContent + (l.title ? "/" + l.title : ""); });
        var wantLabels = [W.file, W.volume, W.loop + "/" + W.loopTip];
        if (JSON.stringify(labels) !== JSON.stringify(wantLabels)) throw new Error("the labels read " + JSON.stringify(labels));
        if (pf(15576).textContent !== W.browse || pf(15578).textContent !== W.preview) throw new Error("Browse and Preview read otherwise");
        var bw = pf(15573).getBoundingClientRect().width, sw = pf(15584).getBoundingClientRect().width;
        if (Math.abs(bw - 260) > 0.5 || Math.abs(sw - 180) > 0.5) throw new Error("the box is " + bw + " wide and the slider " + sw);
        if (pf(15592).title !== W.loopTip) throw new Error("the switch's tooltip reads otherwise");

        // -- Sound File --
        B.step("Sound File");
        await B.typeThenLeave(pf(15573), "page-check.wav", "the Sound File box");
        await stepIs("SoundFilePath", is("page-check.wav"), "the typed file");
        await B.waitFor(function () { return pf(15573).title === "page-check.wav"; }, 4000, "the box's tooltip");
        B.click(pf(15580), "Sound File's reset");
        await stepIs("SoundFilePath", is(""), "the file reset");
        await B.waitFor(function () { return pf(15573).value === "" && pf(15573).title === ""; }, 4000, "the box emptied");
        rec(15573, "the Sound File box writes the typed file to SoundFilePath when it loses the focus, and shows it as its tooltip. "
            + "Read on a fresh connection");
        rec(15580, "Sound File's reset puts SoundFilePath back to empty, which the box shows. Read on a fresh connection");

        // -- Volume --
        B.step("Volume");
        await B.typeThenLeave(pf(15586), "40", "the Volume box");
        await stepIs("SoundVolume", is(40), "Volume 40");
        await B.waitFor(function () { return +pf(15584).value === 40; }, 4000, "the slider at 40");
        await B.typeThenLeave(pf(15586), "150", "the Volume box");
        await stepIs("SoundVolume", is(100), "Volume kept to 100");
        await B.waitFor(function () { return pf(15586).value === "100"; }, 4000, "the box at 100");
        await B.slide(pf(15584), 25, "the Volume slider");
        await stepIs("SoundVolume", is(25), "Volume 25 from the slider");
        await B.waitFor(function () { return pf(15586).value === "25"; }, 4000, "the box at 25");
        B.click(pf(15588), "Volume's reset");
        await stepIs("SoundVolume", is(100), "Volume reset");
        rec(15586, "the Volume box writes 40, and 150 lands as 100, which the setter keeps to 0 through 100, and the slider "
            + "follows. Read on a fresh connection");
        rec(15584, "the Volume slider writes 25, which the box shows. Read on a fresh connection");
        rec(15588, "Volume's reset puts SoundVolume back to 100. Read on a fresh connection");

        // -- Loop Until Stopped --
        B.step("Loop Until Stopped");
        B.click(pf(15592), "Loop Until Stopped");
        await stepIs("SoundLoop", is(true), "the loop on");
        B.click(pf(15594), "Loop's reset");
        await stepIs("SoundLoop", is(false), "the loop reset");
        await B.waitFor(function () { return pf(15592).querySelector("input").checked === false; }, 4000, "the switch off");
        rec(15592, "Loop Until Stopped turns SoundLoop on, with the tooltip on its label and itself. Read on a fresh connection");
        rec(15594, "Loop's reset puts SoundLoop back off, which the switch shows. Read on a fresh connection");

        // -- Browse... to the file picker --
        B.step("Browse to the file picker");
        var heard = B.asks(["BrowseSoundFile_Click"]);
        handFiles([new File([wav()], "pagecheck-pick.wav", { type: "audio/wav" })]);
        await realClick(pf(15576), "Browse" + HAND);
        await stepIs("SoundFilePath", endsWith("/pagecheck-pick.wav"), "the picked file kept on the box");
        if (lastAccept !== ACCEPT) throw new Error("the picker offered " + lastAccept);
        if (heard.got.length !== 1 || typeof (heard.got[0].arg && heard.got[0].arg.token) !== "string") throw new Error("Browse sent " + heard.got.length + " calls");
        var kept = step().SoundFilePath;
        // The same file again: the box keeps the one it has, as the same
        // bytes, so the step's file stays and no second copy is made.
        handFiles([new File([wav()], "pagecheck-pick.wav", { type: "audio/wav" })]);
        await realClick(pf(15576), "Browse" + HAND);
        await B.waitFor(function () { return heard.got.length === 2; }, 6000, "Browse's call with the same file");
        await B.sleep(1500);
        await stepIs("SoundFilePath", is(kept), "the same file kept once");
        if (!args.playFirst) await previewCheck();
        handFiles([new File(["not a sound"], "pagecheck-notes.txt", { type: "text/plain" })]);
        await realClick(pf(15576), "Browse" + HAND);
        await B.waitFor(function () { return heard.got.length === 3; }, 6000, "Browse's call with a text file");
        await B.sleep(1500);
        await stepIs("SoundFilePath", is(kept), "a text file changing nothing");
        // A file named as a package that is none: PadForge registers
        // nothing (SoundPackageManager.cs 89-92), and the box drops the
        // copy it made.
        handFiles([new File(["not a package"], "pagecheck-bad.pfsounds")]);
        await realClick(pf(15576), "Browse" + HAND);
        await B.waitFor(function () { return heard.got.length === 4; }, 6000, "Browse's call with a false package");
        await B.sleep(1500);
        await stepIs("SoundFilePath", is(kept), "a false package changing nothing");
        if (list(M.root().SoundPackages).length || M.root().PackageSoundsOffered !== false) throw new Error("a false package was registered");
        handFiles(null);
        var opens = pickerOpened;
        await realClick(pf(15576), "Browse" + HAND);
        await B.waitFor(function () { return pickerOpened === opens + 1; }, 4000, "the picker opened");
        await B.sleep(800);
        if (heard.got.length !== 4) throw new Error("a canceled picker sent a call");
        handFiles([new File([zip([["beep.wav", wav()]])], ONE + ".pfsounds")]);
        await realClick(pf(15576), "Browse" + HAND);
        await stepIs("SoundFilePath", is("pfsound://" + ONE + "/beep.wav"), "the package's one sound");
        await B.waitFor(function () { return M.root().PackageSoundsOffered === true && list(M.root().SoundPackages).length === 1; }, 6000,
            "the package registered");
        heard.stop();
        out.notes.push("Browse sent " + heard.got.length + " calls for 5 files, the picker's accept list held the dialog's first kinds");

        // -- Pick a Sound --
        B.step("Pick a Sound");
        var w = await browseToWindow("Pick a Sound");
        if (one(w, ".pr-dlg-title", "the title").textContent !== W.title || one(w, ".pr-dlg-subtitle", "the line under it").textContent !== W.subtitle)
            throw new Error("the window's title or the line under it reads otherwise");
        var row1 = "beep.wav/" + ONE + "/" + W.play.replace("{0}", "beep.wav");
        if (rowsText(w) !== row1 || pickedIndex(w) !== 0) throw new Error("the rows read " + rowsText(w) + ", picked " + pickedIndex(w));
        if (footButtons(w) !== [W.browseFiles, W.cancel, W.use].join("|")) throw new Error("the foot reads " + footButtons(w));
        var shownWindow = P().PickSoundDialog;
        M.invoke(shownWindow, "BoxPlaySoundBefore");
        heard = B.asks(["Play_Click"]);
        await realClick(one(w, ".ps-row .ps-play", "Play"), "Play");
        await B.waitFor(function () { return heard.got.length === 1; }, 4000, "Play's call");
        await B.sleep(2000);
        M.invoke(shownWindow, "BoxPlaySoundAfter");
        heard.stop();
        if (!heard.got[0].arg || heard.got[0].arg.index !== 0 || !win()) throw new Error("Play sent another index or closed the window");
        recDlg(58, "a row's Play, named and tipped Play and the sound's name, sends Play_Click with the row's index and leaves the "
            + "window open");
        await realClick(one(w, ".pr-dlg-foot > .pr-dlg-button", "Cancel"), "Cancel");
        await closed("the window closed by Cancel");
        await stepIs("SoundFilePath", is("pfsound://" + ONE + "/beep.wav"), "Cancel changing nothing");
        recDlg(35, "Cancel closes the window, which a fresh connection no longer sees, and the step keeps its sound");
        w = await browseToWindow("Pick a Sound again");
        await B.press(one(w, ".ps-row", "the row"), "Escape", "the row");
        await closed("the window closed by Escape");

        // Browse Files with a package of two sounds: the window closes and
        // opens again for the package's sounds, with no Browse Files.
        B.step("Browse Files with a package");
        w = await browseToWindow("Pick a Sound a third time");
        heard = B.asks(["BrowseButton_Click"]);
        handFiles([new File([zip([["chime.wav", wav()], ["ding.wav", wav()]])], TWO + ".pfsounds")]);
        var first = P().PickSoundDialog;
        await realClick(one(w, ".ps-browse", "Browse Files"), "Browse Files");
        var second = await B.waitFor(function () {
            var d = P().PickSoundDialog;
            return d && first && d.$id !== first.$id && win() && all(win(), ".ps-row").length === 2 && d;
        }, 10000, "the package's own window");
        w = win();
        heard.stop();
        if (heard.got.length !== 1 || typeof (heard.got[0].arg && heard.got[0].arg.token) !== "string") throw new Error("Browse Files sent " + heard.got.length + " calls");
        var two = ["chime.wav", "ding.wav"].map(function (n) { return n + "/" + TWO + "/" + W.play.replace("{0}", n); }).join("|");
        if (rowsText(w) !== two || pickedIndex(w) !== 0) throw new Error("the package's rows read " + rowsText(w));
        if (shown(w.querySelector(".ps-browse"))) throw new Error("the package's window shows Browse Files");
        var rows = all(w, ".ps-row");
        await realClick(one(rows[1], ".ps-name", "the second row's name"), "the second row");
        if (pickedIndex(w) !== 1 || document.activeElement !== rows[1]) throw new Error("a press did not pick and focus the second row");
        heard = B.asks(["OkButton_Click"]);
        await realClick(one(w, ".pr-dlg-foot > .ember-primary", "Use Sound"), "Use Sound");
        await closed("the window closed by Use Sound");
        heard.stop();
        if (heard.got.length !== 1 || !heard.got[0].arg || heard.got[0].arg.index !== 1) throw new Error("Use Sound sent another row");
        await stepIs("SoundFilePath", is("pfsound://" + TWO + "/ding.wav"), "the package's second sound");
        // The first window, closed by Browse Files: a call on it does
        // nothing (model/PageRoot.PickSound.cs, Shown).
        M.invoke(first, "OkButton_Click", { index: 0 });
        await B.sleep(1200);
        await stepIs("SoundFilePath", is("pfsound://" + TWO + "/ding.wav"), "a closed window's Use Sound changing nothing");
        if (P().PickSoundDialog) throw new Error("a closed window's call opened a window");
        recDlg(32, "Browse Files posts the picked package and sends BrowseButton_Click with its token: the box registers it and "
            + "opens the window again for its two sounds, without Browse Files. Read on a fresh connection");
        recDlg(37, "Use Sound sends OkButton_Click with the row a press picked, which closes the window and makes the row's "
            + "sound the step's. Read on a fresh connection");

        // Every package's sounds, the step's own picked, a search by a
        // typed letter, and a double click on Play and on a row.
        B.step("the list");
        w = await browseToWindow("Pick a Sound with three sounds");
        var three = ["beep.wav/" + ONE, "chime.wav/" + TWO, "ding.wav/" + TWO].map(function (x) {
            return x + "/" + W.play.replace("{0}", x.split("/")[0]);
        }).join("|");
        if (rowsText(w) !== three || pickedIndex(w) !== 2) throw new Error("the rows read " + rowsText(w) + ", picked " + pickedIndex(w));
        rows = all(w, ".ps-row");
        await realClick(one(rows[0], ".ps-name", "the first row's name"), "the first row");
        if (pickedIndex(w) !== 0) throw new Error("a press did not pick the first row");
        key(rows[0], "c");
        await B.waitFor(function () { return pickedIndex(w) === 1 && document.activeElement === rows[1]; }, 2000, "the search's pick");
        await B.sleep(1200);
        key(rows[1], "d");
        await B.waitFor(function () { return pickedIndex(w) === 2 && document.activeElement === rows[2]; }, 2000, "the search's second pick");
        heard = B.asks(["Play_Click", "SoundList_MouseDoubleClick"]);
        await doubleClick(one(rows[0], ".ps-play", "the first row's Play"), "the first row's Play");
        await B.waitFor(function () { return heard.got.length >= 2; }, 4000, "Play's two calls");
        await B.sleep(300);
        if (heard.got.some(function (g) { return g.command === "SoundList_MouseDoubleClick"; }) || !win() || pickedIndex(w) !== 2)
            throw new Error("a double click on Play used a sound or moved the pick");
        await doubleClick(one(rows[1], ".ps-name", "the second row's name"), "the second row");
        await closed("the window closed by a double click");
        heard.stop();
        var dbl = heard.got.filter(function (g) { return g.command === "SoundList_MouseDoubleClick"; });
        if (dbl.length !== 1 || dbl[0].arg.index !== 1) throw new Error("the double click sent " + dbl.length + " calls");
        await stepIs("SoundFilePath", is("pfsound://" + TWO + "/chime.wav"), "the double-clicked sound");
        recDlg(44, "the list shows every package's sounds with the step's own picked, a press picks a row, a typed letter "
            + "picks the next row that starts with it, a double click on Play plays it twice and uses nothing, and a double "
            + "click on a row sends SoundList_MouseDoubleClick with it, which makes its sound the step's. Read on a fresh connection");

        // Enter on a row runs Use Sound, the default.
        w = await browseToWindow("Pick a Sound for Enter");
        rows = all(w, ".ps-row");
        await B.press(rows[1], "ArrowDown", "the picked row");
        if (pickedIndex(w) !== 2 || document.activeElement !== rows[2]) throw new Error("Down did not pick the next row");
        await B.press(rows[2], "Enter", "the third row");
        await closed("the window closed by Enter");
        await stepIs("SoundFilePath", is("pfsound://" + TWO + "/ding.wav"), "Enter's sound");

        // Browse Files with a loose file, and with the picker canceled.
        B.step("Browse Files with a file");
        w = await browseToWindow("Pick a Sound for a file");
        handFiles([new File([wav()], "pagecheck-loose.wav", { type: "audio/wav" })]);
        await realClick(one(w, ".ps-browse", "Browse Files"), "Browse Files");
        await closed("the window closed by Browse Files");
        await stepIs("SoundFilePath", endsWith("/pagecheck-loose.wav"), "the loose file kept on the box");
        var loose = step().SoundFilePath;
        w = await browseToWindow("Pick a Sound for a canceled picker");
        heard = B.asks(["BrowseButton_Click"]);
        handFiles(null);
        await realClick(one(w, ".ps-browse", "Browse Files"), "Browse Files");
        await closed("the window closed by a canceled picker");
        heard.stop();
        if (heard.got.length !== 1 || heard.got[0].arg) throw new Error("the canceled picker sent " + heard.got.length + " calls or a file");
        await stepIs("SoundFilePath", is(loose), "a canceled picker changing nothing");
        // A reference to a step of another pad's, and to the device's
        // settings: neither call opens a window or changes a step, as the
        // box takes a step of the pad's own macros alone
        // (model/PageRoot.Macros.cs, StepOf).
        B.step("references to no step of the pad's");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems().length === 2; }, 10000, "a second controller");
        var otherIndex = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (q) { return made.indexOf(q) < 0; })[0];
        made.push(otherIndex);
        var other = await B.waitFor(function () { var q = S.padOf(otherIndex); return q && Array.isArray(q.Macros) && q; }, 10000, "the second pad");
        M.invoke(other, "AddSoundMacroCommand");
        var otherStep = await B.waitFor(function () {
            var q = S.padOf(otherIndex), m = q && list(q.Macros)[0];
            return m && list(m.Actions)[0];
        }, 8000, "the second pad's step");
        otherPads.push(otherIndex);
        location.hash = "#/pad/" + (pi + 1);
        var ownBefore = step().SoundFilePath;
        M.invoke(P(), "BrowseSoundFile_Click", { $ref: otherStep.$id });
        M.invoke(P(), "PreviewSoundFile_Click", { $ref: otherStep.$id });
        M.invoke(P(), "BrowseSoundFile_Click", { $ref: P().DeviceConfig.$id });
        await B.sleep(1500);
        var fo = await B.fresh();
        if (fo.get(padId, "PickSoundDialog") || fo.get(other.$id, "PickSoundDialog")) throw new Error("a reference to no step of the pad's opened a window");
        if (fo.get(otherStep.$id, "SoundFilePath") !== "" || fo.get(stepId, "SoundFilePath") !== ownBefore)
            throw new Error("a reference to no step of the pad's changed a step");
        out.notes.push("Browse... and Preview with another pad's step, and Browse... with the device's settings, opened no window and changed no step");
        if (args.playFirst) {
            await B.waitFor(function () { return shown(pf(15578)); }, 10000, "the step's fields again");
            await previewCheck();
        }

        rec(15576, "Browse... opens the computer's picker while no package holds a sound, offering " + ACCEPT + ": a sound file "
            + "becomes the step's, kept on the box, the same file again keeps the one copy, a text file, a file "
            + "named as a package that is none and a canceled picker change nothing, and a package of one sound registers and "
            + "makes it the step's. With a package's sound it opens Pick a Sound and no "
            + "picker. Read on a fresh connection");
        out.notes.push("Browse Files with a sound file closed the window and made the file the step's, and with the picker canceled "
            + "sent its call with no file, which closed the window and changed nothing");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            if (padId != null && P() && P().PickSoundDialog) {
                M.invoke(P().PickSoundDialog, "Cancel");
                await B.waitFor(function () { return !P().PickSoundDialog; }, 4000, "the window closed for the clean-up");
            }
            if (padId != null && P() && macroId != null && M.byId(macroId)) {
                M.set(P(), "SelectedMacro", M.byId(macroId));
                await B.waitFor(function () { return P().SelectedMacro && P().SelectedMacro.$id === macroId; }, 4000, "the macro picked to remove");
                M.invoke(P(), "RemoveMacroCommand");
                await B.waitFor(function () { return list(P().Macros).length === 0; }, 4000, "the macro removed");
            }
            for (var q = 0; q < otherPads.length; q++) {
                var op = S.padOf(otherPads[q]), om = op && list(op.Macros)[0];
                if (!op || !om) continue;
                M.set(op, "SelectedMacro", om);
                await B.waitFor(function () { var x = S.padOf(otherPads[q]); return x.SelectedMacro && x.SelectedMacro.$id === om.$id; }, 4000, "the second pad's macro picked");
                M.invoke(S.padOf(otherPads[q]), "RemoveMacroCommand");
                await B.waitFor(function () { return list(S.padOf(otherPads[q]).Macros).length === 0; }, 4000, "the second pad's macro removed");
            }
            [ONE, TWO].forEach(function (name) {
                if (list(M.root().SoundPackages).some(function (p) { return p && p.Name === name; }))
                    M.invoke(M.root(), "PackageRemove_Click", { name: name });
            });
            await B.waitFor(function () { return list(M.root().SoundPackages).length === 0; }, 6000, "the packages unregistered");
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j], count = S.navItems().length;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return S.navItems().length === count - 1; }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers and " + list(M.root().SoundPackages).length
                + " sound packages");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
