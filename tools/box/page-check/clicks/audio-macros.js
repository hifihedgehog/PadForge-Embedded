// Clicks the Sound Macros line of the Audio group's fold list
// (pages/pad-audio.js, PadPage.xaml 13367-13400) on a box with a
// DualSense: the test one that tools/linux-probe/uhid-persona.c makes on
// a board. The run makes an Xbox controller holding that device, as Add
// a Controller's tiles make one (MainWindow.xaml.cs 6264-6281), opens its
// Lights & Sound section and reads each change back on a fresh connection.
// What it checks:
// - The line's words and icon, and its summary, the number of the pad's
//   macros that play a sound, with the line for none while there are none.
// - New Sound Macro runs AddSoundMacroCommand (PadViewModel.cs 7360-7380):
//   a macro named Sound Macro and the next number, holding one Play Sound
//   step, picked, and Macros & Menus opened, which the page shows.
// - A macro's row shows the files its steps play. PadForge works them out
//   on each read and raises no change for them (MacroItem.cs 1922-1935), so
//   a row made before the step had its file still shows none, and the row
//   made as the section comes on the page again shows it.
// - A macro whose step stops being Play Sound leaves the list, as the
//   view model follows each step's type (7230-7284).
// - A macro's row sends SoundMacroRow_Click with its macro, which picks
//   it and opens Macros & Menus (OpenSoundMacro, 7383-7388). The call
//   with a reference to no macro of the pad's changes nothing: the run
//   tries the device's settings and a second slot's own sound macro,
//   which it makes and takes away.
// The run removes the macros it made and deletes the controller at the
// end, whatever happened before. Run it with the settings
// copied first and put back after, and the test DualSense running.
//
// With phone in the settings, a port, the run needs no DualSense: it serves
// the Web Controller on that port, where web-phone.py joins on the box,
// takes the phone's device, and tells this page alone that the device has a
// speaker, so the page draws the group. The macros, the calls and the files are the box's all the
// same. The Web Controller is put back at the end.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, wasOpen = null, line = null, otherMacros = [];
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad", "PadForge Test Joystick"];
    var phone = typeof args.phone === "number" ? args.phone : 0, web = null;
    function engine() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        header: "Sound Macros", // 4341
        desc: "Sounds are played by macros: a trigger (button press, release, hold, or formula) plus a Play Sound " +
            "action. Build them here or under Macros & Menus. Delays, repeats, and toggles all work.", // 4342
        add: "New Sound Macro", // 4343
        none: "No sound macros yet. Create one and pick a sound file and a trigger.", // 4344
        open: "Open this macro under Macros & Menus", // 4345
        name: "Sound Macro {0}" // 4346
    };

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(l, check) { out.records.push({ line: l, check: check }); }
    function P() { return M.byId(padId); }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function card() { var l = lights(), g = l && l.querySelector('[data-name="TabAudio"]'); return g && g.querySelector(".audio-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function all(scope, sel) { return Array.prototype.slice.call(scope.querySelectorAll(sel)); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // The sound macros' names on the page's model, or on a fresh graph.
    function soundNames(f) {
        return list(f ? f.get(padId, "SoundMacros") : P().SoundMacros).map(function (m) {
            m = f ? deref(f, m) : m;
            return m && typeof m === "object" ? String(m.Name) : "?";
        }).join("|");
    }
    async function soundMacrosAre(names, what) {
        var want = names.join("|");
        try {
            await B.waitFor(function () { return soundNames() === want && P().HasNoSoundMacros === (names.length === 0); }, 6000, what);
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": the page's model reads " + soundNames());
        }
        var f = await B.fresh();
        if (soundNames(f) !== want || f.get(padId, "HasNoSoundMacros") !== (names.length === 0))
            throw new Error(what + ": a fresh connection reads " + soundNames(f));
    }
    function strip() { return all(document, ".section-strip-button"); }
    async function toSection(i, what) {
        await B.section(pi, what);
        await B.waitFor(function () { return strip()[i].getAttribute("aria-checked") === "true"; }, 6000, what + " shown");
    }
    function macroNamed(name) { return list(P().Macros).filter(function (m) { return m && m.Name === name; })[0] || null; }
    function rowsShown() {
        return all(line, ".sound-macro-rows > button").map(function (b) {
            return [one(b, ".sound-macro-name", "a row's name").textContent, one(b, ".sound-macro-files", "a row's files").textContent, b.title].join("/");
        });
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        // PadForge names a phone's device for its layout and a number, such as
        // Xbox 360 Web Controller 1.
        function test(r) { return phone ? / Web Controller \d+$/.test(r.ProductName) : NAMES.indexOf(r.ProductName) >= 0; }
        if (phone) {
            var e = engine();
            web = { port: e.WebControllerPort };
            if (e.EnableWebController === true) { web = null; throw new Error("the Web Controller is on before the run"); }
            M.set(e, "WebControllerPort", phone);
            await B.waitFor(function () { return engine().WebControllerPort === phone; }, 8000, "the run's port");
            M.set(e, "EnableWebController", true);
            await B.waitFor(function () {
                return list(M.root().Devices.Devices).some(function (r) { return r && r.IsOnline === true && test(r); });
            }, 40000, "a phone on the Web Controller");
        }
        var devs = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && test(r);
        });
        if (devs.length !== 1) throw new Error(devs.length + " connected rows are the test device's, not 1");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(devs[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            if (phone && p && p.SelectedDeviceCaps && typeof p.SelectedDeviceCaps === "object") p.SelectedDeviceCaps.hasAudio = true;
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAudio === true && Array.isArray(p.Macros) && p;
        }, 15000, "the controller's device with the Audio group");
        if (phone) out.notes.push("the device is a phone's, which this page alone takes for one with a speaker");
        padId = pad.$id;
        if (list(pad.Macros).length) throw new Error("the new slot holds " + list(pad.Macros).length + " macros");
        out.notes.push("made slot " + pi + ", with no macros");

        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        await B.waitFor(function () { return strip().length > 5; }, 10000, "the section strip");
        await toSection(4, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Sound Output card");
        await B.ownOffer();
        var tray = one(card(), ":scope > .fold-list.part-tray", "the card's fold list");
        line = one(tray, ':scope > .fold-card[data-state-key="Pad.Sound.Macros"]', "the Sound Macros line");
        wasOpen = line.classList.contains("expanded");

        // -- The line --
        B.step("the line");
        var head = one(line, ":scope > .fold-line > .fold-head", "the line's head");
        var words = [one(line, ":scope > .fold-line > .fold-header", "the header").textContent, head.title];
        if (JSON.stringify(words) !== JSON.stringify([W.header, W.desc])) throw new Error("the line reads " + JSON.stringify(words));
        if (line.getAttribute("data-symbol") !== "MusicNote124" || line.getAttribute("data-size") !== "18.55")
            throw new Error("the line's icon is " + line.getAttribute("data-symbol") + " at " + line.getAttribute("data-size"));
        await soundMacrosAre([], "no sound macros at the start");
        if (line.getAttribute("data-summary") !== "0") throw new Error("the summary reads " + line.getAttribute("data-summary"));
        if (!line.classList.contains("expanded")) B.click(head, "the line's head");
        var add = await B.waitFor(function () {
            var b = line.querySelector(".sound-macro-new");
            return b && shown(b) && b;
        }, 3000, "New Sound Macro");
        if (add.textContent !== W.add) throw new Error("New Sound Macro reads " + add.textContent);
        var none = one(line, ".card-description", "the line for no sound macros");
        if (!shown(none) || none.textContent !== W.none) throw new Error("the line for none " + (shown(none) ? "reads " + none.textContent : "is hidden"));

        // -- New Sound Macro --
        B.step("New Sound Macro");
        await realClick(add, "New Sound Macro");
        var first = W.name.replace("{0}", "1");
        await soundMacrosAre([first], "the first sound macro");
        var m1 = macroNamed(first);
        var steps1 = list(m1 && m1.Actions);
        if (steps1.length !== 1 || steps1[0].Type !== "PlaySound") throw new Error("the new macro's steps are " + steps1.map(function (a) { return a && a.Type; }).join(","));
        await B.waitFor(function () {
            return P().SelectedMacro && P().SelectedMacro.$id === m1.$id && P().SelectedConfigTab === 1 && strip()[5].getAttribute("aria-checked") === "true";
        }, 6000, "the new macro picked under Macros & Menus");
        var f1 = await B.fresh();
        var sel = deref(f1, f1.get(padId, "SelectedMacro"));
        if (!sel || sel.$id !== m1.$id || f1.get(padId, "SelectedConfigTab") !== 1) throw new Error("a fresh connection reads another macro or tab");
        rec(13376, "New Sound Macro makes Sound Macro 1 with one Play Sound step, picks it and opens Macros & Menus, which the "
            + "page shows. Read on a fresh connection");

        // -- The list --
        B.step("the list");
        await toSection(4, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 6000, "the card again");
        line = one(one(card(), ":scope > .fold-list.part-tray", "the fold list"), ':scope > .fold-card[data-state-key="Pad.Sound.Macros"]', "the line");
        if (!line.classList.contains("expanded")) B.click(one(line, ":scope > .fold-line > .fold-head", "the head"), "the line's head");
        await B.waitFor(function () {
            return line.getAttribute("data-summary") === "1" && rowsShown().join("|") === first + "//" + W.open
                && !shown(line.querySelector(".card-description"));
        }, 6000, "one row and the summary 1");
        await realClick(one(line, ".sound-macro-new", "New Sound Macro"), "New Sound Macro");
        var second = W.name.replace("{0}", "2");
        await soundMacrosAre([first, second], "the second sound macro");
        await toSection(4, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 6000, "the card a third time");
        line = one(one(card(), ":scope > .fold-list.part-tray", "the fold list"), ':scope > .fold-card[data-state-key="Pad.Sound.Macros"]', "the line");
        await B.waitFor(function () { return line.getAttribute("data-summary") === "2" && rowsShown().length === 2; }, 6000, "two rows");
        // The first macro's step takes a file while its row stands, once the
        // lists the section asked for as it came on the page are in
        // (RefreshAudioGroup, pages/pad-lights.js).
        await B.sleep(1500);
        var told = B.tap(m1.$id, ["SoundFilesSummary"]), lists = B.tap(padId, ["SoundMacros"]);
        M.set(steps1[0], "SoundFilePath", "/page-check/one.wav");
        await B.waitFor(function () { return M.byId(steps1[0].$id).SoundFileName === "one.wav"; }, 6000, "the first macro's file on the box");
        await B.sleep(500);
        var kept = rowsShown()[0] === first + "//" + W.open, why = rowsShown().join("; ") + ", heard " + told.stop().length + " and lists " + lists.stop().length;
        await toSection(5, "Macros & Menus");
        await toSection(4, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 6000, "the card with the file");
        line = one(one(card(), ":scope > .fold-list.part-tray", "the fold list"), ':scope > .fold-card[data-state-key="Pad.Sound.Macros"]', "the line");
        await B.waitFor(function () { return rowsShown()[0] === first + "/one.wav/" + W.open; }, 6000, "the first macro's row to show its file");
        var ff = await B.fresh();
        if (ff.get(m1.$id, "SoundFilesSummary") !== "one.wav") throw new Error("a fresh connection reads other files for the first macro");
        if (!kept) throw new Error("the row showed the file before it was made again: " + why);
        out.notes.push("a row made before its macro's step had a file showed none, and the row made as the section came back showed one.wav, as a fresh connection reads it");
        // The second macro's step made a key press: it leaves the list.
        var m2 = macroNamed(second);
        M.set(list(m2.Actions)[0], "Type", "KeyPress");
        await soundMacrosAre([first], "the second macro gone from the list");
        await B.waitFor(function () { return line.getAttribute("data-summary") === "1" && rowsShown().length === 1; }, 6000, "one row again");
        out.notes.push("a macro whose step became a key press left the list, and the summary went from 2 to 1");

        // -- A row --
        B.step("a row");
        M.set(P(), "SelectedMacro", m2);
        await B.waitFor(function () { return P().SelectedMacro && P().SelectedMacro.$id === m2.$id; }, 6000, "the other macro picked");
        // A reference to no macro of the pad's changes nothing: the box
        // takes only the pad's own macro, as a row holds one
        // (model/PageRoot.AudioFolds.cs).
        // A second slot's own sound macro is the case that tells the
        // check apart: a macro, but no macro of this pad's.
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
        await B.waitFor(function () { return S.navItems().length === 2; }, 10000, "a second controller");
        var otherIndex = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) < 0; })[0];
        made.push(otherIndex);
        var other = await B.waitFor(function () { var p = S.padOf(otherIndex); return p && Array.isArray(p.Macros) && p; }, 10000, "the second pad");
        M.invoke(other, "AddSoundMacroCommand");
        var otherMacro = await B.waitFor(function () {
            var p = S.padOf(otherIndex);
            return p && list(p.SoundMacros).length === 1 && list(p.SoundMacros)[0];
        }, 8000, "the second pad's sound macro");
        otherMacros.push([otherIndex, otherMacro.$id]);
        // The second pad's command opened its own section, which can move
        // the page: the first pad's page and pick are put back.
        location.hash = "#/pad/" + (pi + 1);
        M.set(P(), "SelectedMacro", m2);
        await B.waitFor(function () { return P().SelectedMacro && P().SelectedMacro.$id === m2.$id; }, 6000, "the other macro picked again");
        var tabBefore = P().SelectedConfigTab;
        M.invoke(P(), "SoundMacroRow_Click", P().DeviceConfig);
        M.invoke(P(), "SoundMacroRow_Click", otherMacro);
        var f0 = await B.fresh();
        var sel0 = deref(f0, f0.get(padId, "SelectedMacro"));
        if (!sel0 || sel0.$id !== m2.$id || f0.get(padId, "SelectedConfigTab") !== tabBefore)
            throw new Error("a reference to no macro of the pad's moved the pick or the tab");
        out.notes.push("a reference to the device's settings and one to another pad's sound macro each left the pick and the tab as they were");
        await toSection(4, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 6000, "the card once more");
        line = one(one(card(), ":scope > .fold-list.part-tray", "the fold list"), ':scope > .fold-card[data-state-key="Pad.Sound.Macros"]', "the line");
        await B.waitFor(function () { return rowsShown().length === 1; }, 6000, "the one row again");
        M.set(P(), "SelectedMacro", m2);
        await B.waitFor(function () { return P().SelectedMacro && P().SelectedMacro.$id === m2.$id; }, 6000, "the other macro picked before the row");
        var heard = B.asks(["SoundMacroRow_Click"]);
        var rowButton = one(line, ".sound-macro-rows > button", "the first row");
        if (rowButton.disabled) throw new Error("the row is disabled, the pad's calls listing SoundMacroRow_Click: "
            + (list(P().$commands).indexOf("SoundMacroRow_Click") >= 0));
        await realClick(rowButton, "the first row");
        try {
            await B.waitFor(function () {
                return P().SelectedMacro && P().SelectedMacro.$id === m1.$id && P().SelectedConfigTab === 1 && strip()[5].getAttribute("aria-checked") === "true";
            }, 6000, "the row's macro picked under Macros & Menus");
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": calls sent " + heard.got.length + ", picked "
                + (P().SelectedMacro && P().SelectedMacro.Name) + ", tab " + P().SelectedConfigTab);
        }
        heard.stop();
        if (heard.got.length !== 1 || !heard.got[0].arg || heard.got[0].arg.$id !== m1.$id) throw new Error("the row sent " + heard.got.length + " calls");
        var f2 = await B.fresh();
        var sel2 = deref(f2, f2.get(padId, "SelectedMacro"));
        if (!sel2 || sel2.$id !== m1.$id || f2.get(padId, "SelectedConfigTab") !== 1) throw new Error("a fresh connection reads another macro or tab");
        rec(13385, "a sound macro's row, with another macro picked, sends SoundMacroRow_Click once with its macro, which picks "
            + "it and opens Macros & Menus, which the page shows. The rows list the pad's macros that play a sound, with the "
            + "line's summary their number. Read on a fresh connection");

        // -- The keyboard's focus --
        // The row was pressed by the pointer, so the focus stays out of the
        // section it opened. Pressed by a key, its first control takes it.
        B.step("the keyboard's focus");
        var host = document.getElementById("pad-section-host");
        await B.sleep(300);
        if (host.contains(document.activeElement)) throw new Error("the pointer's press put the focus in the section it opened");
        await toSection(4, "Lights & Sound");
        await B.waitFor(function () { return shown(card()); }, 6000, "the card for the key");
        line = one(one(card(), ":scope > .fold-list.part-tray", "the fold list"), ':scope > .fold-card[data-state-key="Pad.Sound.Macros"]', "the line");
        await B.waitFor(function () { return rowsShown().length === 1; }, 6000, "the one row for the key");
        // The section asks the box to read its lists again as it opens, and
        // the answer draws the rows once more.
        await B.sleep(1000);
        rowButton = one(line, ".sound-macro-rows > button", "the first row");
        rowButton.focus();
        ["keydown", "keyup"].forEach(function (type) { rowButton.dispatchEvent(new KeyboardEvent(type, { key: "Enter", bubbles: true })); });
        rowButton.click();
        await B.waitFor(function () { return strip()[5].getAttribute("aria-checked") === "true"; }, 6000, "Macros & Menus opened by the key");
        await B.waitFor(function () { return host.contains(document.activeElement); }, 3000, "the focus in Macros & Menus");
        await B.sleep(500);
        if (!host.contains(document.activeElement)) throw new Error("the section dropped the focus it took");
        var first = Array.prototype.filter.call(host.querySelectorAll("button, select, input, textarea, a[href], [tabindex]"), function (e) {
            return !e.disabled && e.tabIndex >= 0 && e.getClientRects().length;
        })[0];
        if (document.activeElement !== first) throw new Error("the focus is not on the section's first control");
        out.notes.push("pressed by a key, the row's section took the focus on its first control, " + first.tagName.toLowerCase() + " " + JSON.stringify((first.getAttribute("aria-label") || first.textContent).trim().slice(0, 40)) + ", and pressed by the pointer it did not");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            // The macros live on the slot's PadViewModel and in the
            // settings: each one the run made goes again.
            // The second pad's macro goes with its slot's delete below, and
            // first from its pad, as the run made it.
            for (var q = 0; q < otherMacros.length; q++) {
                var op = S.padOf(otherMacros[q][0]), om = M.byId(otherMacros[q][1]);
                if (!op || !om) continue;
                M.set(op, "SelectedMacro", om);
                await B.waitFor(function () { return S.padOf(otherMacros[q][0]).SelectedMacro && S.padOf(otherMacros[q][0]).SelectedMacro.$id === otherMacros[q][1]; }, 4000, "the second pad's macro picked");
                M.invoke(S.padOf(otherMacros[q][0]), "RemoveMacroCommand");
                await B.waitFor(function () { return list(S.padOf(otherMacros[q][0]).Macros).length === 0; }, 4000, "the second pad's macro removed");
            }
            if (padId != null && P()) {
                for (var k = 0; k < 4; k++) {
                    var mine = list(P().Macros).filter(function (m) { return m && /^Sound Macro \d+$/.test(String(m.Name)); })[0];
                    if (!mine) break;
                    M.set(P(), "SelectedMacro", mine);
                    await B.waitFor(function () { return P().SelectedMacro && P().SelectedMacro.$id === mine.$id; }, 4000, "a macro picked to remove");
                    M.invoke(P(), "RemoveMacroCommand");
                    await B.waitFor(function () { return list(P().Macros).indexOf(mine) < 0; }, 4000, "a macro removed");
                }
                out.notes.push("macros left on the slot: " + list(P().Macros).length);
            }
            if (line && wasOpen === false && line.isConnected && line.boxFold && line.boxFold.expanded) line.boxFold.expand(false);
            if (focused) await B.focusPage(false);
            // The highest slot first: a delete moves the slots after it
            // down a place, so each delete waits for the count to drop.
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            left.sort(function (x, y) { return y - x; });
            for (var j = 0; j < left.length; j++) {
                var i2 = left[j], count = S.navItems().length;
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return S.navItems().length === count - 1; }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            if (web) {
                M.set(engine(), "EnableWebController", false);
                await B.waitFor(function () { return engine().EnableWebController === false; }, 8000, "the Web Controller off again");
                M.set(engine(), "WebControllerPort", web.port);
                await B.waitFor(function () { return engine().WebControllerPort === web.port; }, 8000, "the Web Controller's port put back");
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
