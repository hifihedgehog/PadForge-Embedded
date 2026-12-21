// Checks the Settings page's Data & Privacy group (Views/SettingsPage.xaml
// 1771-2107, pages/settings.js) on a box.
//
// The first part only reads: the box's Settings view model and its file
// commands, the group's three cards, the settings file's path and Unsaved
// Changes against the box's own values, the three versions against the
// box's, and that Open Folder is not on the page. With "writes": true in
// --set the run opens the group, checks where its parts stand, and
// searches it. With "reload": true as well it times the box's auto-save
// with no press, then presses Reload and Save around a change of
// BatteryNotifyFull. With "reset": true it saves BatteryNotifyFull and
// BatteryNotifyRepeatMinutes off their defaults and presses Reset to
// Defaults. A reset is not put back here: the caller stops the box's
// service, copies its settings file back and starts it. Reload and Reset
// to Defaults refuse to run on a box that lists a slot, since Reset to
// Defaults deletes every slot (MainWindow.xaml.cs 504-519). The clean-up
// puts back the group, the words and, but for a reset, each value the run
// changed. The notes give values, counts and words only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");
    var Kit = window.BoxPadKit;

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Save: "Save",                                                  // 62
        SettingsFile: "Settings File",                                 // 1323
        CommunityConfigs: "Community Configs",                         // 4937
        Reload: "Reload",                                              // 1325
        ResetToDefaults: "Reset to Defaults",                          // 1326
        OpenFolder: "Open Folder",                                     // 1327
        Diagnostics: "Diagnostics",                                    // 1329
        AppVersion: "App Version",                                     // 1422
        Runtime: ".NET Runtime",                                       // 1423
        Sdl: "SDL Version"                                             // 1424
    };
    // The group buttons in their order (SettingsPage.xaml 287-311), Drivers
    // left out (pages/settings.js).
    var GROUPS = ["General", "Input", "Hardware", "Data"];
    // The auto-save writes the file once no change has come for 2 s
    // (PersistQuietMs, SettingsService.cs 7098 and 7153-7165), and Save
    // clears Unsaved Changes as it writes (5254-5257). A clear well inside
    // the 2 s is a press's own work. 1800 leaves the 250 ms tick its room.
    var QUIET_MS = 2000, PRESS_BY_MS = 1800;

    var g0 = null, q0 = null, v0 = null, r0 = null, changed = false, resetRan = false, fileChecks = [];

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? JSON.stringify(v) : String(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function panel(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function button(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function card(title) { return q('.st-card[data-card="' + title + '"]'); }
    function fileButton(words) {
        var c = card(W.SettingsFile);
        return c ? qa(".st-file-line > .ui-button", c).filter(function (b) { return b.textContent === words; })[0] : null;
    }
    function unsavedLine() { var c = card(W.SettingsFile); return c && q(".st-unsaved", c); }
    function versionOf(label) {
        var c = card(W.Diagnostics);
        var l = c && qa(".st-version-label", c).filter(function (x) { return x.textContent === label; })[0];
        return l ? q(".st-version", l.parentNode) : null;
    }
    function search() { return q(".st-search .dv-search-input"); }
    // The Data group's leaf items a person sees, by what each holds.
    function dataShown() {
        return qa(".st-item", panel("Data")).filter(function (it) { return !it.querySelector(".st-item") && shows(it); })
            .map(function (it) { return it.querySelector(".st-file-line") ? "file" : it.querySelector(".st-version") ? "versions" : "?"; });
    }
    function ms(t) { return Math.round(t) + " ms"; }

    // A change the box marks unsaved: the page's model takes the box's
    // answer and Unsaved Changes, and the page shows the line. Returns the
    // time the page sent it.
    async function dirty(prop, value, what) {
        var t = performance.now();
        M.set(vm(), prop, value);
        changed = true;
        await B.waitFor(function () { return vm()[prop] === value && vm().HasUnsavedChanges === true; }, 1500,
            prop + " " + text(value) + " with Unsaved Changes " + what);
        if (!shows(unsavedLine())) throw new Error("Unsaved Changes does not show while the box holds a change " + what);
        return t;
    }
    async function clean(ms, what) {
        await B.waitFor(function () { return vm().HasUnsavedChanges === false; }, ms, "Unsaved Changes to clear " + what);
        if (shows(unsavedLine())) throw new Error("Unsaved Changes still shows after the box cleared it " + what);
        return performance.now();
    }
    async function freshReads(want, what) {
        var f = await B.fresh(), id = vm().$id;
        Object.keys(want).forEach(function (k) {
            if (f.get(id, k) !== want[k]) throw new Error("a fresh connection reads " + k + " " + text(f.get(id, k)) + ", not " + text(want[k]) + ", " + what);
        });
        return f;
    }

    try {
        if (!B || !M || !Kit) throw new Error("the kit, the page's kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);

        // -- What the page shows of the box, read only --
        var s = await B.waitFor(function () { return vm() && card(W.SettingsFile) && card(W.Diagnostics) && vm(); }, 20000,
            "the box's Settings and the Data group's cards");
        var commands = list(s.$commands);
        ["SaveCommand", "ReloadCommand", "ResetCommand"].forEach(function (c) {
            if (commands.indexOf(c) < 0) throw new Error("the box's Settings offers no " + c);
        });
        var titles = qa(".st-card", panel("Data")).map(function (c) { return c.getAttribute("data-card"); });
        if (JSON.stringify(titles) !== JSON.stringify([W.CommunityConfigs, W.SettingsFile, W.Diagnostics]))
            throw new Error("the Data group's cards are " + JSON.stringify(titles));
        if (qa("#page-settings button").some(function (b) { return b.textContent.trim() === W.OpenFolder; }))
            throw new Error("the page draws Open Folder, which it leaves out");
        [[W.Save, "ember-primary"], [W.Reload, null], [W.ResetToDefaults, "st-reset-defaults"]].forEach(function (p) {
            var b = fileButton(p[0]);
            if (!b) throw new Error("no " + p[0] + " button");
            if (b.disabled) throw new Error(p[0] + " is disabled while the box offers its command");
            if (p[1] && !b.classList.contains(p[1])) throw new Error(p[0] + " lacks its look, " + p[1]);
        });
        var path = q(".st-file-path", card(W.SettingsFile)).textContent;
        if (!s.SettingsFilePath || path !== s.SettingsFilePath) throw new Error("the path differs from the box's SettingsFilePath");
        if (s.SettingsFilePath.slice(-12) !== "PadForge.xml") throw new Error("the box's settings file is not named PadForge.xml");
        if (unsavedLine().hidden !== (s.HasUnsavedChanges !== true))
            throw new Error("Unsaved Changes is " + (unsavedLine().hidden ? "hidden" : "set to show") + " with HasUnsavedChanges " + s.HasUnsavedChanges);
        out.notes.push("the Data group holds Community Configs, Settings File and Diagnostics, the path matches the box's and ends in PadForge.xml, "
            + "Unsaved Changes follows HasUnsavedChanges " + s.HasUnsavedChanges + ", and Open Folder is not drawn");

        // The versions: each row shows the box's own, the .NET and SDL ones
        // as dotted numbers, and SDL's read as a number (SdlVersionKind
        // Number, SettingsViewModel.cs 2224-2250), not a failure's words.
        var f0 = await B.fresh(), id = s.$id;
        [[W.AppVersion, "ApplicationVersion", /\S/], [W.Runtime, "RuntimeVersion", /^\d+\.\d+\.\d+(\.\d+)?$/],
         [W.Sdl, "SdlVersion", /^\d+\.\d+\.\d+$/]].forEach(function (p) {
            var v = versionOf(p[0]);
            if (!v) throw new Error("no " + p[0] + " row");
            var box = s[p[1]];
            if (typeof box !== "string" || !p[2].test(box)) throw new Error("the box's " + p[1] + " reads " + text(box));
            if (v.textContent !== box) throw new Error(p[0] + " shows " + text(v.textContent) + ", not the box's " + text(box));
            if (f0.get(id, p[1]) !== box) throw new Error("a fresh connection reads " + p[1] + " " + text(f0.get(id, p[1])));
        });
        if (s.SdlVersionState !== "Number") throw new Error("the box's SdlVersionState is " + text(s.SdlVersionState));
        out.notes.push("versions: App Version " + text(s.ApplicationVersion) + ", .NET Runtime " + text(s.RuntimeVersion)
            + ", SDL Version " + text(s.SdlVersion) + ", each the box's own, read again on a fresh connection");
        out.records.push({ line: 1897, check: "App Version shows the box's ApplicationVersion " + text(s.ApplicationVersion) + ", read again on a fresh connection" });
        out.records.push({ line: 1903, check: ".NET Runtime shows the box's RuntimeVersion " + text(s.RuntimeVersion) + ", a dotted number, read again on a fresh connection" });
        out.records.push({ line: 1909, check: "SDL Version shows the box's SdlVersion " + text(s.SdlVersion) + ", a dotted number with SdlVersionState Number, read again on a fresh connection" });

        g0 = typeof s.SelectedSettingsGroup === "string" ? s.SelectedSettingsGroup : "";
        q0 = typeof s.SettingsSearchText === "string" ? s.SettingsSearchText : "";
        out.notes.push("the box held the group " + text(g0) + " and the words " + text(q0) + " at the start");

        if (args.writes) {
            if ((args.reload || args.reset) && list(M.root().Pads).length)
                throw new Error("the box lists " + list(M.root().Pads).length + " slots: Reload and Reset to Defaults run only on a box with none");

            // -- The group, where its parts stand, and its search --
            B.step("the Data group");
            if (q0) {
                M.set(vm(), "SettingsSearchText", "");
                await B.waitFor(function () { return vm().SettingsSearchText === ""; }, 5000, "the box's words to clear");
            }
            if (!button("Data").classList.contains("checked")) B.click(button("Data"), "Data & Privacy's button");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "Data" && !panel("Data").hidden; }, 8000, "the Data group to show");
            var line = q(".st-file-line", card(W.SettingsFile)), save = fileButton(W.Save), reset = fileButton(W.ResetToDefaults);
            var lr = line.getBoundingClientRect(), sr = save.getBoundingClientRect(), rr = reset.getBoundingClientRect();
            if (Math.abs(rr.right - lr.right) > 1) throw new Error("Reset to Defaults ends " + (lr.right - rr.right).toFixed(1) + " before its line's end");
            if (Math.abs(rr.top - sr.top) > 1) throw new Error("Reset to Defaults stands on another line than Save in a line " + Math.round(lr.width) + " wide");
            if (Math.abs(lr.height - 44) > 1) throw new Error("the buttons' line is " + lr.height.toFixed(1) + " tall, not 44");
            var row = versionOf(W.Runtime).parentNode;
            var gap = row.getBoundingClientRect().right - versionOf(W.Runtime).getBoundingClientRect().right;
            if (Math.abs(gap - 44) > 1) throw new Error(".NET Runtime's version stands " + gap.toFixed(1) + " from its row's end, not 44");
            // Each version row is 30 with 2 over and under, kept whole in
            // the item's StackPanel (SettingsPage.xaml 21-23 and 1896-1915).
            var tops = [W.AppVersion, W.Runtime, W.Sdl].map(function (l) { return versionOf(l).parentNode.getBoundingClientRect().top; });
            if (Math.abs(tops[1] - tops[0] - 34) > 1 || Math.abs(tops[2] - tops[1] - 34) > 1)
                throw new Error("the version rows stand " + (tops[1] - tops[0]).toFixed(1) + " and " + (tops[2] - tops[1]).toFixed(1) + " apart, not 34");
            out.notes.push("the Data group shows: the buttons' line is " + Math.round(lr.width) + " wide and 44 tall with Reset to Defaults at its end, "
                + "each version stands 44 from its row's end, and the version rows stand 34 apart");

            B.step("the search");
            await B.typeLive(search(), "runtime", "the search box", 40);
            await B.waitFor(function () { return vm().SettingsSearchText === "runtime"; }, 5000, "the box to hold \"runtime\"");
            await B.waitFor(function () { return JSON.stringify(dataShown()) === '["versions"]'; }, 3000, "\"runtime\" to show the versions alone");
            if (!shows(q("h2.st-heading", panel("Data"))) || shows(q("h2.st-heading", panel("Input")))) throw new Error("\"runtime\" shows the wrong headings");
            if (!(await B.press(search(), "Escape", "the search box"))) throw new Error("Escape in the search box was not taken");
            await B.waitFor(function () { return vm().SettingsSearchText === ""; }, 5000, "the box's words to clear after \"runtime\"");
            await B.typeLive(search(), "reload", "the search box", 40);
            await B.waitFor(function () { return vm().SettingsSearchText === "reload"; }, 5000, "the box to hold \"reload\"");
            await B.waitFor(function () { return JSON.stringify(dataShown()) === '["file"]'; }, 3000, "\"reload\" to show the Settings File item alone");
            var esc = await B.press(search(), "Escape", "the search box");
            if (!esc) throw new Error("Escape in the search box was not taken");
            await B.waitFor(function () { return vm().SettingsSearchText === "" && !panel("Data").hidden; }, 5000, "the search to end on Data");
            out.notes.push("\"runtime\" showed the versions alone and \"reload\" the Settings File item alone, under the Data & Privacy heading");

            if (args.reload) {
                v0 = vm().BatteryNotifyFull;
                if (typeof v0 !== "boolean") throw new Error("BatteryNotifyFull is not a bool on the box");
                if (vm().HasUnsavedChanges === true) await clean(QUIET_MS + 3000, "before the run's changes");
                var presses = B.asks(["SaveCommand", "ReloadCommand", "ResetCommand"]);

                // A control: a change with no press clears only with the
                // auto-save, 2 s on.
                B.step("the auto-save");
                var t0 = await dirty("BatteryNotifyFull", !v0, "with no press");
                var quiet = (await clean(QUIET_MS + 3000, "with no press")) - t0;
                if (quiet < PRESS_BY_MS) throw new Error("with no press Unsaved Changes cleared " + ms(quiet) + " after the change, inside the auto-save's 2 s");
                await freshReads({ BatteryNotifyFull: !v0 }, "after the auto-save");
                var tb = await dirty("BatteryNotifyFull", v0, "putting the value back");
                var quiet2 = (await clean(QUIET_MS + 3000, "putting the value back")) - tb;
                await freshReads({ BatteryNotifyFull: v0 }, "after the auto-save put the value back");
                out.notes.push("control: with no press the auto-save cleared Unsaved Changes " + ms(quiet) + " and " + ms(quiet2) + " after a change");

                // Reload drops a change the file does not hold yet. The run
                // keeps the status lines it raises: Reload reads the file
                // through LoadAppSettings (SettingsService.cs 6698 and 520),
                // whose NFC, voice, chat word, handheld and learned key map
                // loads (2526-2541) each raise a change event
                // (NfcTagRegistry.cs 219, VoicePhraseRegistry.cs 205,
                // ChatCommandRegistry.cs 246, HandheldButtonRegistry.cs 278,
                // LearnedKeyMaps.cs 143). While the engine runs InputService
                // queues a Save for each (InputService.cs 11472-11504,
                // 11641-11645, 11665-11695 and 11785-11803,
                // InputService.TwitchChat.cs 213-233), since Start subscribes
                // them (InputService.cs 920 and 1044-1058).
                B.step("Reload");
                var t1 = await dirty("BatteryNotifyFull", !v0, "before Reload");
                var said1 = B.tap(M.root().Main.$id, ["StatusText"]), tp1 = performance.now();
                B.click(fileButton(W.Reload), "Reload");
                var p1 = performance.now() - t1;
                if (p1 >= PRESS_BY_MS) throw new Error("Reload was pressed " + ms(p1) + " after the change, too near the auto-save");
                await B.waitFor(function () { return vm().BatteryNotifyFull === v0; }, 3000, "Reload to bring back BatteryNotifyFull " + v0);
                await B.sleep(QUIET_MS + 1000);
                var lines1 = said1.stop();
                out.notes.push("after Reload the status lines were " + (lines1.length
                    ? lines1.map(function (h) { return text(h.value) + " at " + ms(h.t - tp1); }).join(", ") : "none"));
                await freshReads({ BatteryNotifyFull: v0 }, (QUIET_MS + 1000) + " ms after Reload");
                fileChecks.push("Reload, pressed " + ms(p1) + " after BatteryNotifyFull went " + v0 + " to " + !v0
                    + ", brought back " + v0 + " from the file, and a fresh connection still read " + v0 + " 3 s later, past the auto-save");

                // Save writes the change at once: Unsaved Changes clears well
                // inside the 2 s, and a Reload pressed before the auto-save
                // could run reads the change back from the file.
                B.step("Save");
                var t2 = await dirty("BatteryNotifyFull", !v0, "before Save");
                B.click(fileButton(W.Save), "Save");
                var p2 = performance.now() - t2;
                var c2 = (await clean(3000, "after Save")) - t2;
                if (c2 >= PRESS_BY_MS) throw new Error("Unsaved Changes cleared " + ms(c2) + " after the change, which the auto-save alone does");
                B.click(fileButton(W.Reload), "Reload after Save");
                var p3 = performance.now() - t2;
                if (p3 >= PRESS_BY_MS) throw new Error("Reload after Save was pressed " + ms(p3) + " after the change, too near the auto-save");
                await B.sleep(800);
                await freshReads({ BatteryNotifyFull: !v0 }, "after Save and a Reload");
                fileChecks.push("Save, pressed " + ms(p2) + " after the same change, cleared Unsaved Changes " + ms(c2)
                    + " after it, and a Reload pressed " + ms(p3) + " after it read " + !v0 + " back from the file");

                // Back as it was, through Save.
                await dirty("BatteryNotifyFull", v0, "putting the value back");
                B.click(fileButton(W.Save), "Save putting the value back");
                await clean(3000, "after the put-back's Save");
                await freshReads({ BatteryNotifyFull: v0 }, "after the put-back");
                var sent = presses.stop().map(function (a) { return a.command; });
                out.notes.push("the page sent " + JSON.stringify(sent));
                if (JSON.stringify(sent) !== JSON.stringify(["ReloadCommand", "SaveCommand", "ReloadCommand", "SaveCommand"]))
                    throw new Error("the page sent " + JSON.stringify(sent));
            }

            if (args.reset) {
                // Two values saved off their defaults, false and 0
                // (SettingsService.cs 7946-7947), then the reset.
                B.step("Reset to Defaults");
                r0 = { full: vm().BatteryNotifyFull, repeat: vm().BatteryNotifyRepeatMinutes };
                if (vm().HasUnsavedChanges === true) await clean(QUIET_MS + 3000, "before the reset's values");
                var off = [["BatteryNotifyFull", true], ["BatteryNotifyRepeatMinutes", 5]].filter(function (p) { return vm()[p[0]] !== p[1]; });
                for (var i = 0; i < off.length; i++) await dirty(off[i][0], off[i][1], "before the reset");
                if (off.length) {
                    B.click(fileButton(W.Save), "Save before the reset");
                    await clean(3000, "after the Save before the reset");
                }
                await freshReads({ BatteryNotifyFull: true, BatteryNotifyRepeatMinutes: 5 }, "before the reset");
                // The reset marks the file unsaved as it ends
                // (SettingsService.cs 6676-6682), after its LoadAppSettings
                // (6625) has queued the registries' saves, as Reload's does
                // above. Those saves then write the file and clear the mark
                // well inside the auto-save's 2 s. The run keeps every
                // Unsaved Changes message and status line the box raises
                // after the press, with its time, and waits until Unsaved
                // Changes has stayed clear for 3 s.
                var heard = B.tap(vm().$id, ["HasUnsavedChanges"]), said = B.tap(M.root().Main.$id, ["StatusText"]);
                var tr = performance.now();
                B.click(fileButton(W.ResetToDefaults), "Reset to Defaults");
                resetRan = true;
                await B.waitFor(function () { return vm().BatteryNotifyFull === false && vm().BatteryNotifyRepeatMinutes === 0; }, 8000, "the reset's defaults");
                await B.waitFor(function () { return heard.got.some(function (h) { return h.value === true; }); }, 8000, "the reset to raise Unsaved Changes");
                await B.waitFor(function () {
                    var last = heard.got[heard.got.length - 1];
                    return last && last.value === false && performance.now() - last.t > 3000 && vm().HasUnsavedChanges === false;
                }, QUIET_MS + 12000, "Unsaved Changes to stay clear for 3 s after the reset");
                var marks = heard.stop(), lines = said.stop();
                out.notes.push("after Reset to Defaults: Unsaved Changes " + marks.map(function (h) { return h.value + " at " + ms(h.t - tr); }).join(", ")
                    + ". Status lines: " + (lines.length ? lines.map(function (h) { return text(h.value) + " at " + ms(h.t - tr); }).join(", ") : "none"));
                if (shows(unsavedLine())) throw new Error("Unsaved Changes still shows after the box cleared it after the reset");
                var f9 = await freshReads({ BatteryNotifyFull: false, BatteryNotifyRepeatMinutes: 0, HasUnsavedChanges: false }, "after the reset");
                var root9 = f9.obj(M.root().$id) || {};
                var lastUp = marks.filter(function (h) { return h.value === true; }).pop(), lastDown = marks[marks.length - 1];
                fileChecks.push("Reset to Defaults, with BatteryNotifyFull true and BatteryNotifyRepeatMinutes 5 saved, gave false and 0. "
                    + "Unsaved Changes last came " + ms(lastUp.t - tr) + " after the press and last cleared " + ms(lastDown.t - tr)
                    + " after it, and a fresh connection read false, 0 and no unsaved change");
                out.notes.push("after the reset a fresh connection reads the group " + text(f9.get(vm().$id, "SelectedSettingsGroup"))
                    + " and lists " + list(root9.Pads).length + " pads. The caller restores the settings file");
            }
            if (fileChecks.length)
                out.records.push({ line: 1865, check: fileChecks.join(". ") });
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (vm() && args.writes && g0 !== null) {
                // The values the run changed, unless a reset ran, then the
                // words and the group the box held at the start.
                var want = {}, put = [];
                if (changed && !resetRan) {
                    if (r0) { want.BatteryNotifyFull = r0.full; want.BatteryNotifyRepeatMinutes = r0.repeat; }
                    else if (v0 !== null) want.BatteryNotifyFull = v0;
                }
                want.SettingsSearchText = q0;
                if (g0) want.SelectedSettingsGroup = g0;
                Object.keys(want).forEach(function (k) {
                    if (vm()[k] !== want[k]) { put.push(k); M.set(vm(), k, want[k]); }
                });
                var values = put.some(function (k) { return k.indexOf("BatteryNotify") === 0; });
                await B.sleep(values ? QUIET_MS + 1500 : 1500);
                var f3 = await B.fresh(), id3 = vm().$id;
                var off = Object.keys(want).filter(function (k) { return f3.get(id3, k) !== want[k]; });
                out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                    + (off.length ? "these still changed: " + off.join(", ") : "the start's " + Object.keys(want).join(", "))
                    + (resetRan ? ". The reset stays until the caller restores the settings file" : ""));
                if (off.length) throw new Error("the clean-up left " + off.join(", ") + " changed");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
