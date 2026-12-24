// Plays the run's own sound files on a box in every way PadForge plays one,
// for a run that records the box's sound output: a Play Sound step's
// Preview, Play in Pick a Sound for a package of the files, and with macro
// set in window.__boxClick the steps themselves through PadForge's macro
// engine (InputManager.Step4b.EvaluateMacros.cs). It was written for AAC,
// M4A and WMA files. files holds them as [name, bytes in base64], and
// --set '{"files": [["tone.aac", "//FQ..."]], "macro": true}' gives them.
// With none given it takes a third of a second of a tone in an Ogg file
// under two names, since PadForge asks which sound of a package to use only
// where it holds two.
//
// The run makes an Xbox controller as Add a Controller's tiles make one
// (MainWindow.xaml.cs 6264-6281 at bb59658c8) and a sound macro with New Sound Macro's
// command (PadViewModel.cs 7365-7380). Each file goes to a Play Sound step
// of its own through Browse... and is previewed, and a Delay step follows
// it (MacroItem.cs 2840-2846). One more Play Sound step gets a package of
// all the files, plays each of its rows and uses the second. gap is the wait
// after each sound in milliseconds, 1500 unless given. With macro set the
// macro then runs Always for seconds (12 unless given), which needs a
// controller online, since the engine runs a slot's macros only then
// (InputManager.cs 2375-2465, BeginIdlePoll): the Series pad of
// tools/linux-probe/uinput-series.c. The run removes the macro, the package and the
// controller, whatever happened before. The sounds it posts go with the
// box's next start (model/PageRoot.Packages.cs, SweepKept), and the package
// stays beside the box's program for the run's operator to delete. Run it
// where the box lists no sound package.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {}, gap = args.gap || 1500;
    var out = B.result("Views/PadPage.xaml");
    var OGG = "T2dnUwACAAAAAAAAAAAAAAAAAAAAAAIotXIBE09wdXNIZWFkAQE4AYC7AAAAAABPZ2dTAAAAAAAAAAAAAAAAAAABAAAASZW+VAEuT3B1c1RhZ3"
        + "MGAAAAZmZtcGVnAQAAABQAAABlbmNvZGVyPUxhdmMgbGlib3B1c09nZ1MABHg5AAAAAAAAAAAAAAIAAACguqfuEEUqMzw5NzQ3NCkuLjIvLhx4"
        + "ggG3bH5A5gAACr6ap77/toXXCnHg3Wug48bFwzLGZB5uY1I6RQyKU49EGLCMZKvsmJZ5bFRTMFVOguQWyllJ2McJXVl4oz/3rJiFA1dMArJzAW"
        + "Ny7uj6hhOaw2wtDonfTZ/89r2Bz4Jz/RFWo0d4m6MSUUUArNJTaaTC6h5Wy9NCCE/Wl23jKUJPRqMTnValrkQKoRlEAkOCEVf9nBm1CId4m6MR"
        + "tBy/qJsbyUPSGy+v4iH91Lsxx3P6VYPkAqesTgzglsm4hHZhGOIUMkATzk4zYZ98ik+QyIChX5Z4m6NfdZz8RZ5abl6z34p0Xwxr2jXFeN5Te8"
        + "aDyDhB9iE5sM5/dEQK8N8PRLyQr0SBEMtn47IG4vp4m6MXUV8bHDuWy8PIenIQ7jZkItmyLKgmkA76Lbvi3NgurZdMuMHsn18K5fqrL0AIWzgv"
        + "QoVjeJujX3Wc/Ekyq3wc9F9bv0JKQ80WM2uQ0mzch4Hx2Nnhhw1PXlmxh7rSo/JS2ety6sq+hniboxJTqkh94QP00CjwnBvYodQu4+gSYJNSIq"
        + "V7tTv+FfHiVtTzyVMQ90XDyMRPZHZ3vLOK/AZ4m6MSVs4iKkUE7QfwgaLj7MIEkV+3BI34FFdiGKIir6xSE0kJenPLDpsEjLU4dHtooV+WSJuj"
        + "X3Wc/EWecn9+6eIYk0ozoYGfWH0wph/fP5nDVL7ZIG4hcpj59NRImyrSUUT987G+2fDjpOM3KSEcV3FUHU9QdD7iuxGBM62zxF3YIcAG+BJNQK"
        + "/cSJsrH3Wc/ElKIvEXa6w8OkkSpXbAHUpsFMfLl4xw7TLdGLd8fM+gsmcEufvvgEibKtJRRQCs4qF1xKYZQiaQ8QDiqehSkUUiZuTEuag8eH7b"
        + "R28dlBl406tK16dxKxAISJsq0bQcv1IogXkRkRZNI3Yci9rOyc6DsjFUvFAjB+7rRpBb+rBj7hePaYN/gYxImysfdZz8RdCz6roos6aMBsqJJs"
        + "iwjMQia4VsHqYN0VUmt97q+2WOEqiKhwTiSAXTNfAR54hKq9kho+sr37mj5Iu+Lyr/3gxEiA==";
    var files = list(args.files).length ? args.files : [["pagecheck-tone.ogg", OGG], ["pagecheck-other.ogg", OGG]];
    var HAND = String.fromCharCode(0x2026), PACKAGE = "PageCheckFiles";
    var startHash = location.hash, made = [], focused = false, padId = null, macroId = null;
    var unoffered = null;
    var ownClick = HTMLInputElement.prototype.click;

    function list(v) { return Array.isArray(v) ? v : []; }
    function P() { return M.byId(padId); }
    function actions() { return list(M.byId(macroId).Actions); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function pf(line) { return document.querySelector('.macro-actions-step.picked [data-pf="' + line + '"]'); }
    function win() { var w = document.querySelector(".pr-dialog.ps-dialog"); return shown(w) ? w : null; }
    function clock() { return new Date().toISOString().slice(11, 23); }
    // A name for the notes, with its other letters escaped, since a console
    // may not print them.
    function plain(s) { return s.replace(/[^ -~]/g, function (c) { return "\\u" + ("000" + c.charCodeAt(0).toString(16)).slice(-4); }); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The page's file picker gets this file when it opens. One that does
    // not offer the file's kind fails the run at its end.
    function handFile(file) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            if (this.accept.split(",").indexOf(file.name.slice(file.name.lastIndexOf("."))) < 0) unoffered = file.name;
            var input = this, dt = new DataTransfer();
            dt.items.add(file);
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    function bytes(text) { return Uint8Array.from(atob(text), function (c) { return c.charCodeAt(0); }); }
    function crc32(b) {
        var c = 0xFFFFFFFF;
        for (var i = 0; i < b.length; i++) {
            c ^= b[i];
            for (var k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
        }
        return (c ^ 0xFFFFFFFF) >>> 0;
    }
    // A zip of stored entries, as a package, with the names in UTF-8.
    function zip(entries) {
        var parts = [], central = [], at = 0;
        entries.forEach(function (e) {
            var name = new TextEncoder().encode(e[0]), data = e[1], crc = crc32(data);
            var head = new Uint8Array(30 + name.length), d = new DataView(head.buffer);
            d.setUint32(0, 0x04034b50, true); d.setUint16(4, 20, true); d.setUint16(6, 0x800, true); d.setUint16(12, 0x21, true);
            d.setUint32(14, crc, true); d.setUint32(18, data.length, true); d.setUint32(22, data.length, true);
            d.setUint16(26, name.length, true); head.set(name, 30);
            var cd = new Uint8Array(46 + name.length), c = new DataView(cd.buffer);
            c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(14, 0x21, true);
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
    // Adds a step of a type with Add Action, or takes the macro's first,
    // which New Sound Macro made a Play Sound step.
    async function add(type) {
        if (type === "PlaySound" && actions().length === 1 && !actions()[0].SoundFilePath) return actions()[0].$id;
        var count = actions().length;
        M.invoke(M.byId(macroId), "AddActionCommand");
        var id = (await B.waitFor(function () { return actions().length === count + 1 && actions()[count]; }, 8000, "a new step")).$id;
        M.set(M.byId(id), "Type", type);
        await B.waitFor(function () { return M.byId(id).Type === type; }, 8000, "the step as " + type);
        return id;
    }
    async function pickStep(id) {
        M.set(M.byId(macroId), "SelectedAction", M.byId(id));
        await B.waitFor(function () { var s = M.byId(macroId).SelectedAction; return s && s.$id === id && shown(pf(15576)); }, 10000,
            "the Play Sound step's fields");
    }
    async function delay() {
        var id = await add("Delay");
        M.set(M.byId(id), "DurationMs", gap);
        await B.waitFor(function () { return M.byId(id).DurationMs === gap; }, 8000, "the Delay's length");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices) && Array.isArray(r.SoundPackages);
        }, 20000, "the graph's controllers, devices and sound packages");
        var before = S.navItems().map(function (n) { return n.PadIndex; });
        if (list(M.root().SoundPackages).length) throw new Error("the box lists a sound package at the start: run this where it lists none");
        var device = null;
        if (args.macro) {
            device = String((await B.waitFor(function () {
                var d = list(M.root().Devices.Devices).filter(function (r) {
                    return r && r.IsOnline === true && r.IsHiddenFromList !== true && /Xbox Series/.test(r.ProductName || "");
                });
                return d[0];
            }, 15000, "a Series pad online")).InstanceGuid);
        }

        B.step("making the controller and the sound macro");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: device });
        await B.waitFor(function () { return S.navItems().length === before.length + 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (q) { return before.indexOf(q) < 0; });
        padId = (await B.waitFor(function () { var p = S.padOf(made[0]); return p && Array.isArray(p.Macros) && p; }, 15000, "the controller's pad")).$id;
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (made[0] + 1);
        M.invoke(P(), "AddSoundMacroCommand");
        macroId = (await B.waitFor(function () {
            var m = P() && list(P().Macros)[0];
            return m && list(m.Actions).length === 1 && list(m.Actions)[0].Type === "PlaySound" && m;
        }, 10000, "the sound macro")).$id;

        for (var i = 0; i < files.length; i++) {
            var name = files[i][0], id = await add("PlaySound");
            B.step("Browse and Preview with " + name);
            await pickStep(id);
            handFile(new File([bytes(files[i][1])], name));
            await realClick(pf(15576), "Browse" + HAND);
            await B.waitFor(function () { return String(M.byId(id).SoundFilePath).slice(-name.length - 1) === "/" + name; }, 8000,
                name + " kept on the box as the step's file");
            out.notes.push(clock() + " Preview of " + plain(name));
            await realClick(pf(15578), "Preview");
            await B.sleep(gap);
            await delay();
        }

        B.step("a package of the files");
        var last = await add("PlaySound");
        await pickStep(last);
        handFile(new File([zip(files.map(function (f) { return [f[0], bytes(f[1])]; }))], PACKAGE + ".pfsounds"));
        await realClick(pf(15576), "Browse" + HAND);
        await B.waitFor(function () { return P().PickSoundDialog && win() && win().querySelectorAll(".ps-row").length === files.length; }, 10000,
            "Pick a Sound with the package's sounds");
        var rows = Array.prototype.slice.call(win().querySelectorAll(".ps-row"));
        for (var k = 0; k < rows.length; k++) {
            out.notes.push(clock() + " Play of the package's " + plain(rows[k].querySelector(".ps-name").textContent));
            await realClick(rows[k].querySelector(".ps-play"), "a row's Play");
            await B.sleep(gap);
        }
        var used = rows[Math.min(1, rows.length - 1)].querySelector(".ps-name");
        await realClick(used, "the row to use");
        await realClick(win().querySelector(".pr-dlg-foot > .ember-primary"), "Use Sound");
        await B.waitFor(function () { return !P().PickSoundDialog && /^pfsound:/.test(M.byId(last).SoundFilePath); }, 8000, "the package's sound as the step's");
        out.notes.push("the last step plays " + plain(M.byId(last).SoundFilePath));
        await delay();

        if (args.macro) {
            B.step("the macro");
            out.notes.push(clock() + " the macro set to Always, " + actions().length + " steps");
            M.set(M.byId(macroId), "TriggerMode", "Always");
            await B.waitFor(function () { return M.byId(macroId).TriggerMode === "Always"; }, 8000, "the macro set to Always");
            await B.sleep((args.seconds || 12) * 1000);
            M.set(M.byId(macroId), "TriggerMode", "OnPress");
            await B.waitFor(function () { return M.byId(macroId).TriggerMode === "OnPress"; }, 8000, "the macro back to On Press");
            out.notes.push(clock() + " the macro back to On Press");
        }
        if (unoffered) throw new Error("the picker does not offer " + plain(unoffered));
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        HTMLInputElement.prototype.click = ownClick;
        try {
            if (padId && P() && P().PickSoundDialog) {
                M.invoke(P().PickSoundDialog, "Cancel");
                await B.waitFor(function () { return !P().PickSoundDialog; }, 4000, "the window closed for the clean-up");
            }
            if (padId && P() && macroId && list(P().Macros).some(function (m) { return m.$id === macroId; })) {
                M.set(P(), "SelectedMacro", M.byId(macroId));
                await B.waitFor(function () { var x = P(); return x.SelectedMacro && x.SelectedMacro.$id === macroId; }, 4000, "the macro picked");
                M.invoke(P(), "RemoveMacroCommand");
                await B.waitFor(function () { return list(P().Macros).length === 0; }, 4000, "the macro removed");
            }
            if (list(M.root().SoundPackages).some(function (p) { return p && p.Name === PACKAGE; })) {
                M.invoke(M.root(), "PackageRemove_Click", { name: PACKAGE });
                await B.waitFor(function () { return list(M.root().SoundPackages).length === 0; }, 6000, "the package unregistered");
            }
            if (focused) await B.focusPage(false);
            for (var j = made.length - 1; j >= 0; j--) {
                if (!S.navItems().some(function (n) { return n.PadIndex === made[j]; })) continue;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made[j] });
                await B.waitFor(function () { return !S.navItems().some(function (n) { return n.PadIndex === made[j]; }); }, 10000, "the slot's delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers and " + list(M.root().SoundPackages).length + " sound packages");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    out.records = [];
    return out;
})()
