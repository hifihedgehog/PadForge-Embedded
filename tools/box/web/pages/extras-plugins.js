// The Extras page's Plugins (#600, Views/ExtrasPage.xaml 527-533 and
// 3584-3806 at bb59658c8): the tile under With Other Programs, the page
// with its status card, and the two plugins PadForge has inside itself. The
// Test Controller is a controller that moves by itself, and Replay plays a
// problem recording back as the devices that made it. Both run on the box
// (model/PluginsHost.cs), and their devices are rows of the Devices page.
//
// Your Plugins (3808-3890), Add a Plugin (3892-3903) and More (3905-3958),
// which holds the plugin kit and a plugin's log, are left out. A plugin of
// another maker's is a program that PadForge starts in a Windows job
// (Services/Plugins/PluginLauncher.cs), a script's through the interpreter
// that Windows' registry names (PluginPrograms.cs), and the box starts none.
//
// pages/extras.js holds the catalog this extra joins and the parts every
// extra's page shares (BoxShell.extrasParts).
(function (window) {
    "use strict";

    var S = window.BoxShell, UI = window.BoxUI, P = S.extrasParts;

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = BoxWords({
        Common_Stop: "Stop",                                         // 105
        Extras_Tile_Plugins: "Add devices that programs provide.",   // 459
        Extras_Plugins_Title: "Plugins",                             // 680
        Extras_Plugins_Switch: "Run Plugins",                        // 681
        Plugins_Card_BuiltIn: "Built In",                            // 683
        Plugins_TestController: "Test Controller",                   // 684
        Plugins_TestController_Note: "A controller that moves by itself, so a mapping can be tried with no hardware " +
            "in hand. Its sticks, its triggers or both move together and then rest, while the buttons it presses take " +
            "turns.",                                                // 685
        Plugins_Replay: "Replay",                                    // 686
        Plugins_Replay_Note: "Plays a problem recording back as the devices that made it, with the timing they had. " +
            "They are new devices on this PC, mapped as you or a profile map them.", // 687
        Plugins_Replay_Recording: "Recording",                       // 688
        Plugins_Replay_Open: "Open a Recording\u2026",               // 689
        Plugins_Replay_None: "No recording is open.",                // 690
        Plugins_Replay_Playback: "Playback",                         // 692
        Plugins_Replay_Play: "Play",                                 // 693
        Plugins_Replay_Repeat: "Repeat",                             // 694
        Plugins_Replay_Filter: "Problem recordings|*.zip;*.log|All files|*.*", // 697
        Plugins_Replay_Line: "Plays a problem recording back as the devices that made it, with their timing.", // 766
        Pad_ResetSection_Format: "Reset {0}"                         // 2087
    });

    function str(v) { return typeof v === "string" ? v : ""; }

    // PluginsTile (527-533) and the page. UsbPlug24 stands in for MDL2's
    // ECF0, WiredUSB.
    S.extrasCatalog.push({
        key: "Plugins", group: "Programs", symbol: "UsbPlug24", title: W.Extras_Plugins_Title,
        line: W.Extras_Tile_Plugins, switchLabel: W.Extras_Plugins_Switch,
        on: "EnablePlugins", status: "PluginsStatus", page: pluginsPage
    });

    // PluginsPage (3584-3806): the crumb, the head with the switch, the
    // status card, whose flame burns while a plugin runs (3694-3706), and
    // Built In, 26 under it (PluginsSection, 3657-3660).
    function pluginsPage(m, x) {
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, W.Extras_Plugins_Title));
        page.appendChild(P.pageHead(m, x, W.Extras_Tile_Plugins));
        page.appendChild(P.statusCard(m, x.on, "IsPluginsRunning", x.status));
        page.appendChild(S.h("h2", "ex-card-title ex-pl-section", W.Plugins_Card_BuiltIn));
        page.appendChild(testController(m));
        page.appendChild(replay(m));
        return page;
    }

    // A plugin's fold card in a list of its own (PluginLine, 3591-3656): its
    // name, under it its state line, and the buttons and the switch at the
    // line's end, open or closed, before the chevron. o: { key, header,
    // description, end (the parts at the line's end), body (its settings) }.
    // The state line is written through setSummary.
    function pluginLine(o) {
        var list = S.h("div", "fold-list ex-pl-list");
        var line = S.h("div", "part-line ex-pl-line");
        line.setAttribute("data-ui", "FoldCard");
        line.setAttribute("data-state-key", o.key);
        line.setAttribute("data-header", o.header);
        line.setAttribute("data-description", o.description);
        var end = S.h("span", "ex-pl-end");
        end.setAttribute("data-part", "switch");
        o.end.forEach(function (part) { end.appendChild(part); });
        line.appendChild(end);
        line.appendChild(o.body);
        list.appendChild(line);
        list.setSummary = function (words) {
            line.setAttribute("data-summary", words);
            var said = line.querySelector(":scope > .fold-line > .fold-summary");
            if (said) said.setAttribute("aria-live", "polite");
            UI.refresh(line);
        };
        return list;
    }

    // The Test Controller (3711-3742): its state (TestControllerLine), its
    // switch and reset, its settings, and Reset All at their end.
    function testController(m) {
        var vm = m.vm, kit = m.kit;
        var body = S.h("div", "ex-pl-body");
        body.appendChild(settingsView(m));
        var foot = S.h("div", "ex-pl-foot");
        body.appendChild(foot);
        var card = pluginLine({
            key: "Extras.Plugins.TestController", header: W.Plugins_TestController, description: W.Plugins_TestController_Note,
            end: [kit.switchCheck(m.src, vm, "TestControllerOn", W.Plugins_TestController), P.reset(m, "TestControllerOn", W.Plugins_TestController)],
            body: body
        });
        function said() { card.setSummary(str(vm.TestControllerLine)); }
        m.src.watch(vm, "TestControllerLine", said);
        said();
        if (vm.TestControllerSettings) foot.appendChild(kit.resetAllButton(m.src, vm.TestControllerSettings, "ResetAllCommand",
            W.Pad_ResetSection_Format.replace("{0}", function () { return W.Plugins_TestController; })));
        return card;
    }

    // Replay (3744-3806): Open a Recording while Replay is on, its switch
    // and reset. Under them the open recording's name and length, or that
    // none is open. While one is open, Play, Stop and where playback is,
    // then Repeat. The note stands last.
    function replay(m) {
        var vm = m.vm, kit = m.kit, src = m.src;
        var open = S.h("button", "ui-button ex-button ex-pl-open", W.Plugins_Replay_Open);
        open.type = "button";
        open.addEventListener("click", function () { openRecording(m); });
        var body = S.h("div", "ex-pl-body");

        var recording = P.row(m, W.Plugins_Replay_Recording);
        var file = S.h("span", "ex-pl-said");
        file.setAttribute("data-fills", "");
        recording.add(file);
        body.appendChild(recording);

        var playback = P.row(m, W.Plugins_Replay_Playback);
        var play = S.h("button", "ui-button ex-button ex-pl-play", W.Plugins_Replay_Play);
        play.type = "button";
        kit.commandButton(src, play, vm, "ReplayPlayCommand");
        var stop = S.h("button", "ui-button ex-button ex-pl-play ex-pl-stop", W.Common_Stop);
        stop.type = "button";
        kit.commandButton(src, stop, vm, "ReplayStopCommand");
        var at = S.h("span", "ex-pl-said ex-pl-at");
        at.setAttribute("data-fills", "");
        at.setAttribute("aria-live", "polite");
        playback.add(play, stop, at);
        body.appendChild(playback);

        var repeat = P.row(m, W.Plugins_Replay_Repeat);
        repeat.add(kit.switchCheck(src, vm, "ReplayRepeat", W.Plugins_Replay_Repeat), P.reset(m, "ReplayRepeat", W.Plugins_Replay_Repeat));
        body.appendChild(repeat);
        body.appendChild(S.h("div", "ex-small ex-row-note", W.Plugins_Replay_Note));

        var card = pluginLine({
            key: "Extras.Plugins.Replay", header: W.Plugins_Replay, description: W.Plugins_Replay_Note,
            end: [open, kit.switchCheck(src, vm, "ReplayOn", W.Plugins_Replay), P.reset(m, "ReplayOn", W.Plugins_Replay)],
            body: body
        });
        card.setSummary(W.Plugins_Replay_Line);
        function shown() {
            var held = vm.HasReplayFile === true;
            open.hidden = vm.ReplayOn !== true;
            file.textContent = held ? str(vm.ReplayFileLine) : W.Plugins_Replay_None;
            playback.hidden = repeat.hidden = !held;
            at.textContent = str(vm.ReplayPositionLine);
            // The two commands' CanExecute (DashboardViewModel.Plugins.cs
            // 266-272): Play rests while the recording plays, Stop while it
            // does not, and both while Plugins or Replay is off.
            var can = held && vm.EnablePlugins === true && vm.ReplayOn === true, playing = vm.IsReplayPlaying === true;
            play.setEnabled(can && !playing);
            stop.setEnabled(can && playing);
        }
        src.watch(vm, ["EnablePlugins", "ReplayOn", "HasReplayFile", "ReplayFileLine", "ReplayPositionLine", "IsReplayPlaying"], shown);
        shown();
        return card;
    }

    // Open a Recording (OpenRecording_Click, ExtrasPage.xaml.cs 572-588):
    // the computer's file picker for problem recordings, the file posted to
    // the box, and PadForge's handler with it, whose notice says why a file
    // did not open.
    var posting = false;
    function openRecording(m) {
        var files = window.BoxBlissBox;
        if (posting || !files) return;
        files.pickFile(W.Plugins_Replay_Filter, false, function (picked) {
            if (!picked.length) return;
            posting = true;
            files.postFiles(picked, W.Plugins_Replay_Open).then(function (tokens) {
                posting = false;
                if (tokens.length) m.src.invoke(m.vm, "OpenRecording_Click", { token: tokens[0] });
            });
        });
    }

    // -- The settings (Views/PluginSettingsView.xaml) --

    // The Test Controller's settings in the order PadForge declares them
    // (TestController.cs). The view is drawn again when the list is made
    // again. The kinds only another maker's plugin declares (a text, a
    // button, an input, a paragraph, a group's heading and a pad on a row of
    // its own) are left out with those plugins.
    function settingsView(m) {
        var vm = m.vm, box = S.h("div", "ex-pl-settings"), src = null;
        function draw() {
            if (src) src.close();
            src = new m.kit.Source();
            box.textContent = "";
            var host = vm.TestControllerSettings;
            if (!host) return;
            src.watch(host, "Rows", draw);
            (Array.isArray(host.Rows) ? host.Rows : []).forEach(function (item) {
                box.appendChild(Array.isArray(item.Toggles) ? compactRow(m, src, item) : settingItem(m, src, item));
            });
            UI.upgrade(box);
        }
        m.src.watch(vm, "TestControllerSettings", draw);
        m.src.offs.push(function () { if (src) src.close(); });
        draw();
        return box;
    }

    // What a screen reader hears of a setting beside its name: its help and,
    // while its value is not the default, Changed (ChangedStatus).
    function described(src, control, item) {
        function said() {
            var words = [str(item.Help), str(item.ChangedStatus)].filter(function (t) { return t; }).join(" ");
            if (words) control.setAttribute("aria-description", words);
            else control.removeAttribute("aria-description");
        }
        src.watch(item, ["Help", "ChangedStatus"], said);
        said();
        return control;
    }

    // A slider snaps to the setting's step (IsSnapToTickEnabled).
    function numberSlider(m, src, item) {
        return described(src, m.kit.uiSlider(src, item, "Number", {
            min: item.Min, max: item.Max, tick: item.Step, snap: true, small: item.Step, large: item.Step, label: str(item.Name)
        }), item);
    }

    // One declared setting: its name, in ember while its value is not the
    // default (PluginLabel), its control, and its reset. A switch's words
    // stand under the row from the control column (PluginNote). A row is out
    // of sight while the box says so (IsShown), and a status while it says
    // nothing, as Reads per Second does while the Test Controller is off.
    function settingItem(m, src, item) {
        var kit = m.kit, wrap = S.h("div", "ex-pl-item"), kind = str(item.KindWord), name = str(item.Name);
        var row = kit.settingRow({ minHeight: 50 });
        var label = S.h("span", "ex-label ex-pl-label", name);
        row.add(label);
        if (kind === "switch") {
            var check = kit.switchCheck(src, item, "IsOn", name);
            described(src, check.querySelector("input"), item);
            row.add(check);
        } else if (kind === "number") {
            var slider = numberSlider(m, src, item);
            slider.classList.add("ex-pl-slider");
            var says = S.h("span", "ex-pl-number");
            var numbered = function () { says.textContent = str(item.NumberText); };
            src.watch(item, "NumberText", numbered);
            numbered();
            row.add(slider, says);
        } else if (kind === "choice") {
            var combo = kit.comboBox(src, item, "Choice", (Array.isArray(item.Choices) ? item.Choices : []).map(function (c) {
                return { text: str(c.Words), value: str(c.Value) };
            }), { minWidth: 254, label: name });
            combo.classList.add("ex-pl-choice");
            row.add(combo);
        } else if (kind === "status") {
            var status = S.h("span", "ex-pl-said");
            var stated = function () { status.textContent = str(item.StatusText); };
            src.watch(item, "StatusText", stated);
            stated();
            row.add(status);
        }
        if (item.CanReset === true) row.add(kit.settingReset(src, item, "ResetCommand", name));
        wrap.appendChild(row);
        var note = S.h("div", "ex-pl-note");
        wrap.appendChild(note);
        function shown() {
            wrap.hidden = item.IsShown === false || (kind === "status" && !str(item.StatusText));
            label.classList.toggle("changed", item.IsChanged === true);
            if (str(item.HoverHelp)) row.title = item.HoverHelp;
            else row.removeAttribute("title");
            note.textContent = str(item.Help);
            note.hidden = item.HelpInRow !== true;
        }
        src.watch(item, ["IsShown", "IsChanged", "HoverHelp", "Help", "HelpInRow", "StatusText"], shown);
        shown();
        return wrap;
    }

    // By Hand's controls in one row (PluginCompactRow): the pads with their
    // names under them, then the sliders with their names, then the toggles
    // four to a line.
    function compactRow(m, src, row) {
        var wrap = S.h("div", "ex-pl-compact");
        (row.Pads || []).forEach(function (item) {
            var one = S.h("div", "ex-pl-pad-box");
            one.appendChild(described(src, pad(src, item), item));
            one.appendChild(S.h("span", "ex-pl-pad-name", str(item.Name)));
            wrap.appendChild(one);
        });
        var side = S.h("div", "ex-pl-side");
        (row.Sliders || []).forEach(function (item) {
            var line = S.h("div", "ex-pl-side-row");
            line.appendChild(S.h("span", "ex-pl-side-name", str(item.Name)));
            line.appendChild(numberSlider(m, src, item));
            side.appendChild(line);
        });
        var toggles = S.h("div", "ex-pl-toggles");
        (row.Toggles || []).forEach(function (item) { toggles.appendChild(described(src, toggle(src, item), item)); });
        side.appendChild(toggles);
        wrap.appendChild(side);
        function shown() { wrap.hidden = row.IsShown === false; }
        src.watch(row, "IsShown", shown);
        shown();
        return wrap;
    }

    // A compact switch (PluginToggle): a ToggleButton with the setting's
    // name, whose click turns it over and writes IsOn (ToggleButton.OnClick).
    function toggle(src, item) {
        var b = S.h("button", "ui-toggle-button ex-pl-toggle", str(item.Name));
        b.type = "button";
        function shown() { b.setAttribute("aria-pressed", item.IsOn === true ? "true" : "false"); }
        b.addEventListener("click", function () {
            var on = b.getAttribute("aria-pressed") !== "true";
            b.setAttribute("aria-pressed", on ? "true" : "false");
            src.set(item, "IsOn", on);
            src.settle(item, "IsOn", shown);
        });
        src.watch(item, "IsOn", shown);
        shown();
        return b;
    }

    // A pad (Controls/PluginPad.cs): 116 square, a cross through its middle,
    // and a dot 6 in radius, in ember while it is held or off the center. A
    // press puts it under the pointer and a drag takes it along. Let go, it
    // stays where it is with Stay, else it goes back to the center (80-124).
    // An arrow key moves it 5 and Home centers it (126-141). Each axis is
    // -100 to 100 to a tenth, Y down (70-73). The box reads both as one
    // value, "x,y", and takes them in one call.
    var PAD = 116, DOT = 6;
    function pad(src, item) {
        var el = S.h("div", "ex-pl-pad"), dot = S.h("span", "ex-pl-dot");
        el.appendChild(S.h("span", "ex-pl-cross-y"));
        el.appendChild(S.h("span", "ex-pl-cross-x"));
        el.appendChild(dot);
        el.tabIndex = 0;
        el.setAttribute("role", "slider");
        el.setAttribute("aria-label", str(item.Name));
        el.setAttribute("aria-valuemin", "-100");
        el.setAttribute("aria-valuemax", "100");
        var x = 0, y = 0, held = false, sent = null;
        // The presses of a held arrow key come faster than the box answers
        // them, so each steps from the pad's own place. The box's shows again
        // a moment after the last one (settle, which waits on keys).
        var keyed = false, keys = [];

        function draw() {
            dot.style.left = Math.min(PAD - DOT, Math.max(DOT, (x + 100) / 200 * PAD)) + "px";
            dot.style.top = Math.min(PAD - DOT, Math.max(DOT, (y + 100) / 200 * PAD)) + "px";
            dot.classList.toggle("off", held || Math.abs(x) > 0.05 || Math.abs(y) > 0.05);
            el.setAttribute("aria-valuenow", String(Math.round(x)));
            el.setAttribute("aria-valuetext", Math.round(x) + ", " + Math.round(y));
        }
        function read() {
            if (held || keyed) return;
            var parts = str(item.Value).split(","), a = parseFloat(parts[0]), b = parseFloat(parts[1]);
            x = isFinite(a) ? a : 0;
            y = isFinite(b) ? b : 0;
            sent = x + "," + y;
            draw();
        }
        function send() {
            var now = x + "," + y;
            if (now === sent) return;
            sent = now;
            src.invoke(item, "SetPad", { x: x, y: y });
        }
        function put(a, b) {
            x = Math.round(Math.min(100, Math.max(-100, a)) * 10) / 10;
            y = Math.round(Math.min(100, Math.max(-100, b)) * 10) / 10;
            draw();
        }
        function putAt(e) {
            var r = el.getBoundingClientRect();
            put((e.clientX - r.left) / Math.max(1, r.width) * 200 - 100, (e.clientY - r.top) / Math.max(1, r.height) * 200 - 100);
            src.frame(send);
        }
        function release() {
            if (!held) return;
            held = false;
            if (item.Stay !== true) put(0, 0);
            send();
            draw();
        }
        el.addEventListener("pointerdown", function (e) {
            if (e.button !== 0) return;
            e.preventDefault();
            el.focus();
            held = true;
            try { el.setPointerCapture(e.pointerId); } catch (x2) { }
            putAt(e);
        });
        el.addEventListener("pointermove", function (e) { if (held) putAt(e); });
        el.addEventListener("pointerup", release);
        el.addEventListener("lostpointercapture", release);
        el.addEventListener("keydown", function (e) {
            if (e.altKey || e.ctrlKey || e.metaKey) return;
            if (e.key === "ArrowLeft") put(x - 5, y);
            else if (e.key === "ArrowRight") put(x + 5, y);
            else if (e.key === "ArrowUp") put(x, y - 5);
            else if (e.key === "ArrowDown") put(x, y + 5);
            else if (e.key === "Home") put(0, 0);
            else return;
            e.preventDefault();
            keyed = true;
            src.settle(item, "Value", function () {
                keyed = false;
                read();
            }, keys);
            send();
        });
        src.watch(item, "Value", read);
        read();
        return el;
    }
})(window);
