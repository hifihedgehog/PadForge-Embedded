// Clicks the Sound Packages line of the Audio group's fold list
// (pages/pad-audio.js, PadPage.xaml 13401-13438) and the Icon Packages
// block of the menus' part (pages/pad-macros.js, 17379-17433), both drawn
// by the kit's packageBody (pages/pad-kit.js), on a box with the test
// DualSense that tools/linux-probe/uhid-persona.c makes. The
// run makes an Xbox controller holding that device and reads each change
// back on a fresh connection. For each card it checks:
// - Create Package... with two files the script hands the page's file
//   picker: the box makes the package beside its program under the name
//   the save dialog suggests, registers it, and hands the page a copy,
//   which the script takes in place of the shell's download and reads as
//   a zip (model/PageRoot.Packages.cs).
// - Add Package... with that package under another name, which the box
//   keeps and registers with " (2)" after the manifest's name, with it
//   again as Other.zip, which the box keeps under the card's package
//   extension and registers with " (3)", and with a file that is no
//   package, which the list does not take.
// - The list's rows, a press and the arrow keys that pick one, and Remove,
//   which unregisters the picked package by name and sends nothing while
//   none is picked. The line for an empty registry shows while it is
//   empty.
// The Icon Packages block shows while the menus' part has a cell menu
// picked: the run makes a menu with New Menu's command and removes it at
// the end. The files the box kept stay in its folder, as PadForge leaves a
// removed package's file: delete Sounds.pfsounds, Mine.pfsounds,
// Other.pfsounds, Icons.pficons, MyIcons.pficons and Other.pficons there
// after the run. Run it on the board
// with the settings copied first and put back after, and the test
// DualSense running.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, menuId = null;
    var ownClick = HTMLInputElement.prototype.click, ownAnchorClick = HTMLAnchorElement.prototype.click;
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    var HAND = String.fromCharCode(0x2026);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        remove: "Remove", // 66
        sound: {
            header: "Sound Packages", hint: "Zip files of sounds for sound macros", // 4397, 4398
            add: "Add Package" + HAND, addTip: "Add an existing .pfsounds file to the list.", // 4400, 4401
            create: "Create Package" + HAND, createTip: "Pick sound files and save them as a new .pfsounds package.", // 4402, 4403
            removeTip: "Remove the selected package from the list. The file is not deleted.", // 4404
            empty: "No sound packages added.", // 4405
            base: "Sounds", ext: ".pfsounds", // 677
            // The description, less its last sentence on keeping packages
            // next to PadForge.exe (pages/pad-audio.js), 4399.
            desc: "A sound package is one zip file of sounds with the .pfsounds extension. Add one here, then pick its " +
                "sounds in any sound macro. PadForge reads straight from the file and never unpacks it."
        },
        icon: {
            header: "Icon Packages", hint: "Zip files of images for menu cells", // 4423, 4424
            add: "Add Package" + HAND, addTip: "Add an existing .pficons file to the list.", // 4426, 4427
            create: "Create Package" + HAND, createTip: "Pick image files and save them as a new .pficons package.", // 4428, 4429
            removeTip: "Remove the selected package from the list. The file is not deleted.", // 4430
            empty: "No icon packages added.", // 4431
            base: "Icons", ext: ".pficons", // 678
            // The description, less its last sentence on keeping packages
            // next to PadForge.exe (pages/pad-macros.js), 4425.
            desc: "An icon package is one zip file of images with the .pficons extension. Add one here, then pick its " +
                "icons on any menu cell. PadForge reads straight from the file and never unpacks it."
        }
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The registry's list as Name=Path pairs, on the page's model or a
    // fresh graph.
    function regText(member, f) {
        var v = f ? f.get(M.root().$id, member) : M.root()[member];
        return list(v).map(function (p) { return p && typeof p === "object" ? p.Name + "=" + p.Path : "?"; }).join("|");
    }
    async function registryIs(member, pairs, what) {
        var want = pairs.join("|");
        try {
            await B.waitFor(function () { return regText(member) === want; }, 8000, what);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": the page's model reads " + regText(member));
        }
        var f = await B.fresh(), got = regText(member, f);
        if (got !== want) throw new Error(what + ": a fresh connection reads " + got);
    }
    function rowsText(body) {
        return all(body, ".pkg-row").map(function (r) {
            return one(r, ".pkg-name", "a row's name").textContent + "=" + one(r, ".pkg-path", "a row's path").textContent;
        }).join("|");
    }
    // The page's file picker gets these files when it opens.
    function handFiles(files) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownClick.apply(this, arguments);
            var dt = new DataTransfer(), input = this;
            files.forEach(function (f) { dt.items.add(f); });
            input.files = dt.files;
            setTimeout(function () { input.dispatchEvent(new Event("change")); }, 0);
        };
    }
    // The shell's save of a handed file, caught: its url and name.
    var handed = [];
    function catchSaves() {
        HTMLAnchorElement.prototype.click = function () {
            if (this.hasAttribute("download") && String(this.getAttribute("href") || "").indexOf("/transfer/") === 0) {
                handed.push({ url: this.getAttribute("href"), name: this.getAttribute("download") });
                return;
            }
            return ownAnchorClick.apply(this, arguments);
        };
    }
    // A WAV of 8 silent samples, and a PNG of one pixel.
    function wav() {
        var b = new Uint8Array(44 + 16), d = new DataView(b.buffer);
        [82, 73, 70, 70].forEach(function (c, i) { b[i] = c; });
        d.setUint32(4, 36 + 16, true);
        [87, 65, 86, 69, 102, 109, 116, 32].forEach(function (c, i) { b[8 + i] = c; });
        d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 1, true);
        d.setUint32(24, 8000, true); d.setUint32(28, 16000, true); d.setUint16(32, 2, true); d.setUint16(34, 16, true);
        [100, 97, 116, 97].forEach(function (c, i) { b[36 + i] = c; });
        d.setUint32(40, 16, true);
        return b;
    }
    function png() {
        var s = atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==");
        var b = new Uint8Array(s.length);
        for (var i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
        return b;
    }

    // One card's run. body finds the card's body on the page now.
    async function card(kind, body, member, calls, files, lines) {
        var w = W[kind];
        var b = body();
        var buttons = all(b, ".pkg-buttons > button").map(function (x) { return [x.textContent, x.title].join("/"); });
        var want = [[w.add, w.addTip], [w.create, w.createTip], [W.remove, w.removeTip]].map(function (x) { return x.join("/"); });
        if (JSON.stringify(buttons) !== JSON.stringify(want)) throw new Error(kind + "'s buttons read " + JSON.stringify(buttons));
        await registryIs(member, [], kind + "'s registry empty at the start");
        var empty = one(b, ".pkg-empty", kind + "'s line for none");
        if (!shown(empty) || empty.textContent !== w.empty || all(b, ".pkg-row").length) throw new Error(kind + "'s empty state is wrong");

        // -- Create --
        handFiles(files);
        handed = [];
        var heard = B.asks([calls.create]);
        await realClick(all(b, ".pkg-buttons > button")[1], kind + "'s Create Package");
        var made1 = w.base + w.ext;
        await registryIs(member, [w.base + "=" + made1], kind + "'s package made");
        heard.stop();
        if (heard.got.length !== 1 || list(heard.got[0].arg && heard.got[0].arg.tokens).length !== files.length)
            throw new Error(kind + "'s Create sent " + heard.got.length + " calls");
        await B.waitFor(function () { return handed.length === 1; }, 6000, kind + "'s package handed to the page");
        if (handed[0].name !== made1) throw new Error(kind + "'s handed file is named " + handed[0].name);
        var r = await fetch(handed[0].url, { credentials: "same-origin", cache: "no-store" });
        var bytes = new Uint8Array(await r.arrayBuffer());
        if (r.status !== 200 || bytes[0] !== 0x50 || bytes[1] !== 0x4B) throw new Error(kind + "'s handed file is no zip: " + r.status);
        b = body();
        await B.waitFor(function () { return rowsText(b) === w.base + "=" + made1 && !shown(one(b, ".pkg-empty", "the line")); }, 4000,
            kind + "'s row");
        rec(lines.create, "Create Package... posts the picked files and sends " + calls.create + " once with their tokens: the "
            + "box makes " + made1 + " beside its program, registers it as " + w.base + ", and hands the page the file, a "
            + "zip, which the script took in place of the download. The list shows the row and the line for none goes. "
            + "Read on a fresh connection");

        // -- Add --
        var mine = (kind === "sound" ? "Mine" : "MyIcons") + w.ext;
        var other = "Other" + w.ext;
        handFiles([new File([bytes], mine), new File([bytes], "Other.zip"), new File(["not a package"], "notes" + w.ext)]);
        heard = B.asks([calls.add]);
        await realClick(all(b, ".pkg-buttons > button")[0], kind + "'s Add Package");
        var three = [w.base + "=" + made1, w.base + " (2)=" + mine, w.base + " (3)=" + other];
        await registryIs(member, three, kind + "'s packages added");
        heard.stop();
        if (heard.got.length !== 1 || list(heard.got[0].arg && heard.got[0].arg.tokens).length !== 3)
            throw new Error(kind + "'s Add sent " + heard.got.length + " calls");
        b = body();
        await B.waitFor(function () { return rowsText(b) === three.join("|"); }, 4000, kind + "'s three rows");
        rec(lines.add, "Add Package... posts the three picked files and sends " + calls.add + " once: the package posted as "
            + mine + " is kept beside the program and registered as " + w.base + " (2), after its manifest's name, the same "
            + "package posted as Other.zip is kept as " + other + " and registered as " + w.base + " (3), and a file that is "
            + "no package is not listed. Read on a fresh connection");

        // -- The list and Remove --
        heard = B.asks([calls.remove]);
        await realClick(all(b, ".pkg-buttons > button")[2], kind + "'s Remove with none picked");
        await B.sleep(300);
        if (heard.got.length) throw new Error(kind + "'s Remove sent a call with none picked");
        var rows = all(b, ".pkg-row");
        await realClick(rows[1], kind + "'s second row");
        if (!rows[1].classList.contains("selected") || rows[1].getAttribute("aria-selected") !== "true" || document.activeElement !== rows[1])
            throw new Error(kind + "'s press did not pick and focus the second row");
        await B.press(rows[1], "ArrowUp", kind + "'s list");
        if (!rows[0].classList.contains("selected") || rows[1].classList.contains("selected") || document.activeElement !== rows[0])
            throw new Error(kind + "'s Up did not move the pick to the first row");
        rec(lines.list, "the list shows each package's name and stored path, a press picks and focuses a row, and Up moves the "
            + "pick to the row over it");
        await realClick(all(b, ".pkg-buttons > button")[2], kind + "'s Remove");
        await registryIs(member, three.slice(1), kind + "'s first package removed");
        if (heard.got.length !== 1 || !heard.got[0].arg || heard.got[0].arg.name !== w.base) throw new Error(kind + "'s Remove sent the wrong call");
        for (var left = 2; left > 0; left--) {
            b = body();
            await B.waitFor(function () { return all(b, ".pkg-row").length === left; }, 4000, kind + "'s " + left + " rows");
            await realClick(all(b, ".pkg-row")[0], kind + "'s first row");
            await realClick(all(b, ".pkg-buttons > button")[2], kind + "'s Remove");
            await registryIs(member, three.slice(4 - left), kind + "'s packages down to " + (left - 1));
        }
        heard.stop();
        await B.waitFor(function () { b = body(); return all(b, ".pkg-row").length === 0 && shown(one(b, ".pkg-empty", "the line")); }, 4000,
            kind + "'s empty line again");
        rec(lines.remove, "Remove sends nothing while no row is picked, then " + calls.remove + " with the picked package's "
            + "name, which unregisters it, three times, and the line for none comes back. Read on a fresh connection");
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices)
                && Array.isArray(r.SoundPackages) && Array.isArray(r.IconPackages);
        }, 20000, "the graph's controllers, devices and package lists");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        if (devs.length !== 1) throw new Error(devs.length + " connected rows carry the test DualSense's names, not 1");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAudio === true && Array.isArray(p.Menus) && p;
        }, 15000, "the controller's device with the Audio group");
        padId = pad.$id;
        catchSaves();
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        var strip = function () { return all(document, ".section-strip-button"); };
        await B.waitFor(function () { return strip().length > 5; }, 10000, "the section strip");

        // -- Sound Packages --
        B.step("Sound Packages");
        await B.section(pi, "Lights & Sound");
        await B.ownOffer();
        function soundLine() {
            var c = document.querySelector('#pad-section-host .lights-section [data-name="TabAudio"] .audio-card');
            return c && c.querySelector(':scope > .fold-list.part-tray > .fold-card[data-state-key="Pad.Sound.Packages"]');
        }
        var sl = await B.waitFor(function () { var l = soundLine(); return shown(l) && l; }, 10000, "the Sound Packages line");
        if (sl.parentNode.lastElementChild !== sl) throw new Error("Sound Packages is not the tray's last line");
        var words = [one(sl, ":scope > .fold-line > .fold-header", "the header").textContent, one(sl, ":scope > .fold-line > .fold-hint", "the hint").textContent];
        if (words.join("/") !== W.sound.header + "/" + W.sound.hint || sl.getAttribute("data-symbol") !== "Folder24" || sl.getAttribute("data-size") !== "21")
            throw new Error("the Sound Packages line reads " + words.join("/") + " with " + sl.getAttribute("data-symbol"));
        if (one(sl, ":scope > .fold-line > .fold-head", "the head").title !== W.sound.desc) throw new Error("the Sound Packages line's tooltip is not its description less the advice");
        out.notes.push("the Sound Packages line's tooltip is PadForge's description less its sentence on PadForge.exe");
        if (!sl.classList.contains("expanded")) B.click(one(sl, ":scope > .fold-line > .fold-head", "the head"), "the line's head");
        await B.waitFor(function () { return sl.classList.contains("expanded"); }, 3000, "the line open");
        if (one(sl, ".pkg-list", "the list").getAttribute("aria-label") !== W.sound.header) throw new Error("the sound list has no name");
        await card("sound", function () { return one(soundLine(), ".pkg-body", "the sound body"); }, "SoundPackages",
            { add: "PackageAdd_Click", create: "PackageCreate_Click", remove: "PackageRemove_Click" },
            [new File([wav()], "beep.wav", { type: "audio/wav" }), new File([wav()], "boop.wav", { type: "audio/wav" })],
            { add: 13408, create: 13411, remove: 13414, list: 13421 });

        // -- Icon Packages --
        B.step("Icon Packages");
        // New Menu's command opens the menus' part only while the box is in
        // the Macros & Menus section (ShowMacrosPart, PadViewModel.Sections.cs
        // 226-229), so the macros' part comes first (GoToTab 1).
        M.set(P(), "SelectedConfigTab", 1);
        await B.waitFor(function () { return P().SelectedConfigTab === 1; }, 6000, "the Macros & Menus section");
        var before = list(P().Menus).length;
        M.invoke(P(), "AddMenuCommand");
        await B.waitFor(function () {
            var p = P();
            return list(p.Menus).length === before + 1 && p.MacrosPartIndex === 1 && p.SelectedMenu && p.SelectedMenu.IsCellMenu === true;
        }, 8000, "a new cell menu picked in the menus' part");
        menuId = P().SelectedMenu.$id;
        function iconBlock() { return document.querySelector("#pad-section-host .macros-section .icon-packages-block"); }
        var ib = await B.waitFor(function () { var x = iconBlock(); return shown(x) && x; }, 10000, "the Icon Packages block");
        var il = one(ib, ':scope > .fold-list > .fold-card[data-state-key="Pad.Menus.IconPackages"]', "the Icon Packages line");
        var iw = [one(il, ":scope > .fold-line > .fold-header", "the header").textContent, one(il, ":scope > .fold-line > .fold-hint", "the hint").textContent];
        if (iw.join("/") !== W.icon.header + "/" + W.icon.hint || il.getAttribute("data-symbol") !== "Image24" || il.getAttribute("data-size") !== "21")
            throw new Error("the Icon Packages line reads " + iw.join("/") + " with " + il.getAttribute("data-symbol"));
        if (one(il, ":scope > .fold-line > .fold-head", "the head").title !== W.icon.desc) throw new Error("the Icon Packages line's tooltip is not its description less the advice");
        out.notes.push("the Icon Packages line's tooltip is PadForge's description less its sentence on PadForge.exe");
        if (!il.classList.contains("expanded")) B.click(one(il, ":scope > .fold-line > .fold-head", "the head"), "the line's head");
        await B.waitFor(function () { return il.classList.contains("expanded"); }, 3000, "the line open");
        await card("icon", function () { return one(iconBlock(), ".pkg-body", "the icon body"); }, "IconPackages",
            { add: "IconPackageAdd_Click", create: "IconPackageCreate_Click", remove: "IconPackageRemove_Click" },
            [new File([png()], "dot.png", { type: "image/png" }), new File([png()], "dot2.png", { type: "image/png" })],
            { add: 17403, create: 17406, remove: 17409, list: 17416 });
        // The block goes with the menus' part.
        M.set(P(), "SelectedConfigTab", 1);
        await B.waitFor(function () { return P().MacrosPartIndex === 0 && !shown(iconBlock()); }, 6000, "the block hidden in the macros' part");
        out.notes.push("the Icon Packages block hid when the macros' part showed");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            HTMLInputElement.prototype.click = ownClick;
            HTMLAnchorElement.prototype.click = ownAnchorClick;
            ["SoundPackages", "IconPackages"].forEach(function (member) {
                var call = member === "SoundPackages" ? "PackageRemove_Click" : "IconPackageRemove_Click";
                list(M.root()[member]).forEach(function (p) {
                    if (p && /^(Sounds|Icons)( \(\d+\))?$/.test(String(p.Name))) M.invoke(M.root(), call, { name: String(p.Name) });
                });
            });
            if (menuId != null && P() && M.byId(menuId)) {
                M.set(P(), "SelectedMenu", M.byId(menuId));
                await B.waitFor(function () { return P().SelectedMenu && P().SelectedMenu.$id === menuId; }, 4000, "the run's menu picked");
                M.invoke(P(), "RemoveMenuCommand");
                await B.waitFor(function () { return !M.byId(menuId) || list(P().Menus).every(function (m) { return !m || m.$id !== menuId; }); }, 4000, "the run's menu removed");
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j];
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
