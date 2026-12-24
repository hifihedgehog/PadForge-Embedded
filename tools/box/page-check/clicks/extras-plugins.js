// Checks Plugins' tile and page (Views/ExtrasPage.xaml 527 and 3584-3806
// and Views/PluginSettingsView.xaml at bb59658c8) through the page, on a
// box whose plugins are off at their defaults. A plugin's device needs no
// controller, so any box will do. Home's tile shows once the box lists a
// controller, so with none the run makes one, and deletes it at the end.
//
// - The tile under With Other Programs: its words, its switch and its foot.
//   Its face opens the page, and the crumb goes back.
// - The head's switch with its state and its reset, and the status card,
//   its flame lit while a plugin runs.
// - Test Controller: the card opens, its switch adds the device to the
//   box's list and takes it away, the device's own card on the Devices page
//   names the plugin, each of its settings, each reset, and Reset All. By
//   Hand's pads dragged with the mouse and moved with the keys, its
//   triggers and its buttons.
// - The two other ways to the page, with the Test Controller on: its result
//   in Search (LiveCatalog.cs 203-208) and Plugins' tile on Home
//   (HomePage.xaml 1543-1548).
// - Replay: Open a Recording shows with the switch on. A recording the run
//   makes on the box opens, plays, stops and repeats, and a file that is no
//   recording brings PadForge's notice.
//
// A record names a unit of the page's list of parts. What the run proves
// of a line that is no unit there is a note.
//
// The script puts the switches and the Test Controller's settings back, and
// a run that fails deletes the recording it made.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml"), VIEW = "Views/PluginSettingsView.xaml";
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        on: "On", // 77
        off: "Off", // 78
        stop: "Stop", // 105
        group: "With Other Programs", // 444
        line: "Add devices that programs provide.", // 459
        name: "Plugins", // 680
        run: "Run Plugins", // 681
        none: "No plugin runs.", // 682
        builtIn: "Built In", // 683
        test: "Test Controller", // 684
        replay: "Replay", // 686
        open: "Open a Recording\u2026", // 689
        noFile: "No recording is open.", // 690
        play: "Play", // 693
        repeat: "Repeat", // 694
        replayed: "Test Controller (Replay)", // 696 with 684
        addedBy: "Added by Test Controller.", // 760 with 684
        replayLine: "Plays a problem recording back as the devices that made it, with their timing.", // 766
        moves: "What Moves", pattern: "Pattern", moveTime: "Move Time", restTime: "Rest Time", press: "Press Buttons",
        nav: "Press Navigation Buttons", dpad: "Turn the D-Pad", pressTime: "Press Time", controllers: "Controllers",
        byHand: "By Hand", reads: "Reads per Second",
        resetAll: "Reset All" // 2400
    };
    var ownAnchorClick = HTMLAnchorElement.prototype.click, ownInputClick = HTMLInputElement.prototype.click;
    // The controller the run made, whether a recording of it can be on the box,
    // and whether none waited on Home as it was made.
    var made = null, mine = false, home = false;

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function e() { var r = M.root(); return r && r.Live && r.Live.Engine; }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function tile() { return q('#page-extras .ex-tile[data-key="Plugins"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="Plugins"]'); }
    function catalog() { return q("#page-extras .ex-catalog"); }
    function inputOf(words, root) { return q('input[aria-label="' + words + '"]', root || page()); }
    function resetOf(words, root) { return q('button[data-setting-label="' + words + '"]', root || page()); }
    function card(name) {
        return qa(".ex-pl-line", page()).filter(function (c) { return q(".fold-header", c).textContent === name; })[0];
    }
    function summary(name) { return q(".fold-summary", card(name)).textContent; }
    // The settings by the keys the Test Controller declares them with.
    function setting(key) {
        var found = null;
        (e().TestControllerSettings.Rows || []).forEach(function (r) {
            if (r.Key === key) found = r;
            ["Pads", "Sliders", "Toggles"].forEach(function (list) {
                (r[list] || []).forEach(function (i) { if (i.Key === key) found = i; });
            });
        });
        return found;
    }
    function rowOf(words) {
        return qa(".ex-pl-item", page()).filter(function (r) { return q(".ex-pl-label", r).textContent === words; })[0];
    }
    function rowsNamed(name) {
        var d = M.root().Devices;
        return (d && d.Devices || []).filter(function (r) { return r.DeviceName === name && r.IsOnline === true; });
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function freshOf(obj, prop) { var f = await B.fresh(); return f.get(obj.$id, prop); }
    async function valueIs(key, value, what) {
        await B.waitFor(function () { return setting(key).Value === value; }, 8000, what);
        check(await freshOf(setting(key), "Value") === value, "a fresh connection reads another " + key);
    }
    async function switchTo(label, prop, on, what) {
        await realClick(label, what);
        await B.waitFor(function () { return e()[prop] === on; }, 8000, what);
        check(await freshOf(e(), prop) === on, "a fresh connection reads another " + prop);
    }
    // The computer's file picker answered with one file.
    function answerPicker(file) {
        HTMLInputElement.prototype.click = function () {
            if (this.type !== "file") return ownInputClick.apply(this, arguments);
            HTMLInputElement.prototype.click = ownInputClick;
            var opened = this;
            setTimeout(function () {
                var dt = new DataTransfer();
                dt.items.add(file);
                opened.files = dt.files;
                opened.dispatchEvent(new Event("change"));
            }, 0);
        };
    }
    // A problem recording made on the box, as the Diagnostics card makes
    // one, and saved to the page.
    async function recording() {
        var s = settings(), link = null;
        HTMLAnchorElement.prototype.click = function () {
            if (this.hidden && this.href.indexOf("/transfer/") > 0) link = { url: this.href, name: this.download };
            else ownAnchorClick.apply(this, arguments);
        };
        home = M.root().Live.Engine.HasWaitingRecording !== true;
        mine = true;
        M.invoke(s, "RecordProblem_Click");
        await B.waitFor(function () { return settings().IsProblemRecording === true; }, 30000, "the recording to start");
        await B.sleep(6000);
        M.invoke(s, "RecordProblem_Click");
        var review = await B.waitFor(function () { var r = M.root().Main.RecordingReview; return r && (r.CanSave === true || r.CheckFailed === true) && r; }, 30000, "the recording's review");
        check(review.CheckFailed !== true, "the scrub check found the box's own values in the recording, so it cannot be saved");
        M.invoke(review, "Save_Click");
        await B.waitFor(function () { return link; }, 15000, "the saved recording");
        HTMLAnchorElement.prototype.click = ownAnchorClick;
        var r = await fetch(link.url, { credentials: "same-origin" });
        check(r.status === 200, "the recording's file came with " + r.status);
        var bytes = await r.blob();
        await B.waitFor(function () { return !M.root().Main.RecordingReview; }, 8000, "the review to close");
        mine = false;
        return new File([bytes], link.name, { type: "application/zip" });
    }

    try {
        check(B && M, "the kit or the page's model is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () { return e() && e().$id !== undefined && e().TestControllerSettings && tile(); }, 20000, "the box's Dashboard and the tile");
        check(e().EnablePlugins === false && e().TestControllerOn === false && e().ReplayOn === false && e().ReplayRepeat === false
            && setting("moves").IsChanged === false && setting("by-hand").IsOn === false, "the run starts with Plugins off at its defaults");
        check(!M.root().Main.RecordingReview && settings().IsProblemRecording !== true, "a review is open or a recording runs as the run starts");

        // -- The tile --
        B.step("the tile");
        var t = tile(), group = t.closest(".ex-tiles").previousElementSibling;
        check(group && group.textContent === W.group, "the tile's group title differs from PadForge's");
        check(q(".ex-tile-title", t).textContent === W.name && q(".ex-tile-line", t).textContent === W.line, "the tile's words differ");
        check(q(".ex-state", t).textContent === W.off, "the tile's foot does not say Off");
        await switchTo(inputOf(W.run, t).closest("label"), "EnablePlugins", true, "the tile's switch");
        await B.waitFor(function () { return q(".ex-status", t).textContent === W.none && str(e().PluginsStatus) === W.none; }, 8000, "the tile to say that no plugin runs");
        await switchTo(inputOf(W.run, t).closest("label"), "EnablePlugins", false, "the tile's switch");
        out.records.push({ line: 527, check: "the tile under With Other Programs shows PadForge's words, and its switch pressed with the mouse sets EnablePlugins true, when its foot reads No plugin runs., and false, each read on a fresh connection" });
        await realClick(q(".ex-open", t), "the tile's face");
        await B.waitFor(function () { return shows(page()) && !shows(catalog()); }, 5000, "Plugins' page");
        await realClick(q(".ex-crumb-link", page()), "the crumb");
        await B.waitFor(function () { return shows(catalog()) && !shows(page()); }, 5000, "the catalog again");
        out.records.push({ line: 3664, check: "the tile's face opens Plugins' page, and the crumb pressed with the mouse shows the catalog again" });
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()); }, 5000, "Plugins' page again");

        // -- The head and the status --
        B.step("the head");
        check(q(".ex-title", page()).textContent === W.name && q(".ex-line", page()).textContent === W.line, "the head's words differ");
        check(q(".ex-pl-section", page()).textContent === W.builtIn, "the section's title differs");
        var head = q(".ex-page-switch", page()), state = q(".ex-sw-state", head);
        check(state.textContent === W.off, "the page's switch does not say Off");
        await switchTo(inputOf(W.run, head).closest("label"), "EnablePlugins", true, "the page's switch");
        await B.waitFor(function () { return state.textContent === W.on && q(".ex-status-card .ex-status-text", page()).textContent === W.none; }, 5000, "the status card to say that no plugin runs");
        check(q(".ex-status-card .flame", page()).classList.contains("cooling"), "the flame does not wait while no plugin runs");
        out.records.push({ line: 3683, check: "the page's switch shows On or Off and, pressed with the mouse, sets EnablePlugins, read on a fresh connection" });
        await realClick(resetOf(W.run, head), "the switch's reset");
        await B.waitFor(function () { return e().EnablePlugins === false && state.textContent === W.off; }, 8000, "the switch's reset");
        out.records.push({ line: 3687, check: "the switch's reset sends ResetSettingCommand with EnablePlugins: off" });
        await switchTo(inputOf(W.run, head).closest("label"), "EnablePlugins", true, "the page's switch");

        // -- Test Controller --
        B.step("the Test Controller");
        var test = card(W.test);
        if (!test.classList.contains("expanded")) await realClick(q(".fold-head", test), "the Test Controller's line");
        await B.waitFor(function () { return test.classList.contains("expanded") && shows(q(".ex-pl-settings", test)); }, 3000, "the card to open");
        check(!shows(rowOf(W.reads)), "Reads per Second shows while the Test Controller is off");
        await switchTo(inputOf(W.test, test).closest("label"), "TestControllerOn", true, "the Test Controller's switch");
        await B.waitFor(function () { return rowsNamed(W.test).length === 1 && summary(W.test) === str(e().TestControllerLine); }, 8000, "the Test Controller's row on the Devices page's list");
        await B.waitFor(function () { return q(".ex-status-card .flame", page()).classList.contains("lit"); }, 5000, "the flame to burn while it runs");
        var dev = rowsNamed(W.test)[0];
        check(dev.DeviceType === "Gamepad" && dev.AxisCount === 6 && dev.ButtonCount === 11 && dev.PovCount === 1, "the row's shape differs from the Test Controller's");
        out.records.push({ line: 3700, check: "the status card shows the box's PluginsStatus, its flame waiting with Plugins on and no plugin running, and lit while the Test Controller runs" });
        out.records.push({ line: 3720, check: "the Test Controller's switch pressed with the mouse sets TestControllerOn, read on a fresh connection, and a Gamepad row named Test Controller comes online with 6 axes, 11 buttons and a hat" });

        B.step("the device's card");
        location.hash = "#/devices";
        var dvRow = await B.waitFor(function () { return qa("#page-devices .dv-row").filter(function (r) { return shows(r) && r.boxRowView && r.boxRowView.row === rowsNamed(W.test)[0]; })[0]; }, 8000, "the Test Controller's row on the Devices page");
        await realClick(dvRow, "the Test Controller's row");
        await B.waitFor(function () { var d = M.root().Devices.SelectedDevice; return d && d === rowsNamed(W.test)[0]; }, 15000, "the box to pick the Test Controller's row");
        await B.waitFor(function () { return qa("#page-devices .dv-notice").filter(shows).map(function (n) { return n.textContent; }).join("|") === W.addedBy; }, 8000, "the card to say what added the device");
        out.notes.push("proved DevicesPage.xaml 1083-1087: the Test Controller's device, picked with the mouse on the Devices page, says Added by Test Controller. on its card");

        B.step("Search");
        await realClick(q("#tb-search"), "the title bar's Search");
        var query = await B.waitFor(function () { return q(".search-query input"); }, 5000, "Search to open");
        query.value = W.test;
        query.dispatchEvent(new Event("input", { bubbles: true }));
        var hit = await B.waitFor(function () {
            return qa(".search-row").filter(function (r) { return shows(r) && q(".sr-title", r).textContent === W.test && q(".sr-where", r) && q(".sr-where", r).textContent === W.name; })[0];
        }, 5000, "the Test Controller's result with a second line");
        check(q(".sr-where", hit).textContent === W.name, "the result's second line does not name Plugins");
        check(hit.previousElementSibling.classList.contains("search-group") && hit.previousElementSibling.textContent === W.name, "the result does not stand under Plugins");
        await realClick(hit, "the Test Controller's result");
        await B.waitFor(function () { return shows(page()) && !q(".search-query"); }, 8000, "Plugins' page from Search");
        out.notes.push("proved SearchNavigator.cs 94-97: Search lists the Test Controller under Plugins, with Plugins on its second line, and a press on it with the mouse opens Plugins' page");

        B.step("Home's tile");
        location.hash = "#/home";
        if (!(M.root().Pads || []).length) {
            M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: null });
            made = await B.waitFor(function () { var p = (M.root().Pads || [])[0]; return p && { index: p.PadIndex }; }, 15000, "a controller, which Home's extras need");
        }
        var homeTile = function () { return qa('#page-home .home-extra-tile[data-key="Plugins"]').filter(shows)[0]; };
        await B.waitFor(function () {
            var t = homeTile(), said = t && q(".home-extra-status", t);
            return said && q(".home-extra-title", t).textContent === W.name && said.textContent && said.textContent === str(e().PluginsStatus);
        }, 15000, "Plugins' tile on Home with the box's PluginsStatus");
        await realClick(q(".home-extra-open", homeTile()), "Plugins' tile on Home");
        await B.waitFor(function () { return shows(page()); }, 8000, "Plugins' page from Home");
        out.records.push({ file: "Views/HomePage.xaml", line: 1543, check: "while Plugins is on, Home's Extras in Use has its tile with the box's PluginsStatus, and a press on it with the mouse opens Plugins' page" });
        test = card(W.test);
        if (!test.classList.contains("expanded")) await realClick(q(".fold-head", test), "the Test Controller's line");
        await B.waitFor(function () { return shows(q(".ex-pl-settings", test)); }, 3000, "the card open again");

        await B.waitFor(function () { return shows(rowOf(W.reads)) && /^[1-9][0-9]*$/.test(q(".ex-pl-said", rowOf(W.reads)).textContent); }, 8000, "Reads per Second to count");
        out.records.push({ file: VIEW, line: 126, check: "Reads per Second shows a count while the Test Controller runs, and its row is out of sight while it is off" });

        // A status has its card's whole width and wraps at the card's edge.
        // Measured at once, before the box's next count takes its place.
        var said = q(".ex-pl-said", rowOf(W.reads)), count = said.textContent, one = said.getBoundingClientRect().height;
        var wrapped = [600, 110].map(function (n) {
            said.textContent = "word ".repeat(n / 5).trim();
            var r = said.getBoundingClientRect(), c = q(".ex-pl-settings", test).getBoundingClientRect();
            return { lines: Math.round(r.height / one), inside: r.left >= c.left && r.right <= c.right + 0.5 };
        });
        said.textContent = count;
        check(wrapped[0].inside && wrapped[0].lines > 1, "a status of 600 characters takes " + wrapped[0].lines + " lines and " + (wrapped[0].inside ? "stays in" : "leaves") + " its card");
        check(wrapped[1].inside && wrapped[1].lines === 1, "a status of 110 characters takes " + wrapped[1].lines + " lines and " + (wrapped[1].inside ? "stays in" : "leaves") + " its card");
        out.notes.push("a status of 600 characters takes " + wrapped[0].lines + " lines inside its card, and one of 110 stands on one line");

        B.step("the choices");
        await B.comboPick(q("select", rowOf(W.moves)), function (o) { return o.value === "sticks"; }, W.moves);
        await valueIs("moves", "sticks", "What Moves to read sticks");
        check(q(".ex-pl-label", rowOf(W.moves)).classList.contains("changed"), "the changed name is not in ember");
        await B.comboPick(q("select", rowOf(W.pattern)), function (o) { return o.value === "circle"; }, W.pattern);
        await valueIs("pattern", "circle", "Pattern to read circle");
        await B.comboPick(q("select", rowOf(W.controllers)), function (o) { return o.value === "3"; }, W.controllers);
        await valueIs("controllers", "3", "Controllers to read 3");
        await B.waitFor(function () { return (M.root().Devices.Devices || []).filter(function (r) { return r.IsOnline && str(r.DeviceName).indexOf(W.test) === 0; }).length === 3; }, 8000, "three rows");
        out.records.push({ file: VIEW, line: 107, check: "What Moves, Pattern and Controllers picked from their lists set their values, read on a fresh connection, the name of a changed one in ember, and three controllers give three rows" });

        B.step("the sliders");
        await B.slide(q(".ui-slider", rowOf(W.moveTime)), 1.5, W.moveTime);
        await valueIs("move-time", "1.5", "Move Time to read 1.5");
        await B.waitFor(function () { return q(".ex-pl-number", rowOf(W.moveTime)).textContent === "1.5 s"; }, 3000, "Move Time's words");
        await B.slide(q(".ui-slider", rowOf(W.restTime)), 0, W.restTime);
        await valueIs("rest-time", "0", "Rest Time to read 0");
        await B.slide(q(".ui-slider", rowOf(W.pressTime)), 400, W.pressTime);
        await valueIs("press-time", "400", "Press Time to read 400");
        out.records.push({ file: VIEW, line: 93, check: "Move Time, Rest Time and Press Time moved set their values in their steps, read on a fresh connection, with the value and its unit beside them" });

        B.step("the switches");
        await realClick(inputOf(W.press).closest("label"), W.press);
        await valueIs("press-buttons", "false", "Press Buttons off");
        await realClick(inputOf(W.nav).closest("label"), W.nav);
        await valueIs("press-navigation", "true", "Press Navigation Buttons on");
        await realClick(inputOf(W.dpad).closest("label"), W.dpad);
        await valueIs("turn-dpad", "true", "Turn the D-Pad on");
        check(shows(q(".ex-pl-note", rowOf(W.nav))) && q(".ex-pl-note", rowOf(W.nav)).textContent === setting("press-navigation").Help
            && !shows(q(".ex-pl-note", rowOf(W.press))), "the switches' words differ from the box's");
        out.records.push({ file: VIEW, line: 84, check: "Press Buttons, Press Navigation Buttons, Turn the D-Pad and By Hand pressed with the mouse set their values, read on a fresh connection" });
        out.notes.push("proved PluginSettingsView.xaml 209: a switch with words shows them under its row, and one with none shows no line");
        await realClick(resetOf(W.pattern), "Pattern's reset");
        await valueIs("pattern", "sweep", "Pattern's reset");
        out.notes.push("proved PluginSettingsView.xaml 206: a setting's reset sends its ResetCommand, and the setting goes back to its default");

        // -- By Hand --
        B.step("By Hand");
        check(!shows(q(".ex-pl-compact", test)), "By Hand's controls show while it is off");
        await realClick(inputOf(W.byHand).closest("label"), W.byHand);
        await valueIs("by-hand", "true", "By Hand on");
        await B.waitFor(function () { return shows(q(".ex-pl-compact", test)); }, 3000, "By Hand's controls");
        var pads = qa(".ex-pl-pad", test);
        check(pads.length === 2 && qa(".ex-pl-pad-name", test).map(function (n) { return n.textContent; }).join("|") === "Left Stick|Right Stick", "the two pads and their names");
        B.reachable(pads[0], "Left Stick");
        var r = pads[0].getBoundingClientRect();
        // A mouse stands on whole pixels, so the value is that of the pixel.
        var end = Math.round(r.top + r.height * 0.25), up = Math.round(((end - r.top) / r.height * 200 - 100) * 10) / 10;
        await B.mouseDrag([[r.left + r.width / 2, r.top + r.height / 2], [r.left + r.width * 0.75, r.top + r.height * 0.5], [Math.ceil(r.left + r.width), end]]);
        await valueIs("hand-left-stick", "100," + up, "the drag to put the left stick at the right edge, half up");
        check(q(".ex-pl-dot", pads[0]).classList.contains("off"), "the dot is not in ember off the center");
        await B.press(pads[0], "Home", "Left Stick");
        await valueIs("hand-left-stick", "0,0", "Home to center the left stick");
        await B.press(pads[1], "ArrowUp", "Right Stick");
        await B.press(pads[1], "ArrowLeft", "Right Stick");
        await valueIs("hand-right-stick", "-5,-5", "the arrows to move the right stick by 5");
        await B.press(pads[1], "Home", "Right Stick");
        await valueIs("hand-right-stick", "0,0", "Home to center the right stick");
        await B.holdKey(pads[1], "ArrowRight", 15);
        await valueIs("hand-right-stick", "75,0", "15 presses of a held arrow to move the right stick by 75");
        await B.press(pads[1], "Home", "Right Stick");
        await valueIs("hand-right-stick", "0,0", "Home to center the right stick again");
        out.records.push({ file: VIEW, line: 260, check: "a pad dragged with the mouse sets both its axes, read on a fresh connection, stays where it is let go, and the arrow keys move it by 5 a press, a held key's too, and Home centers it" });
        var triggers = qa(".ex-pl-side .ui-slider", test);
        await B.slide(triggers[0], 60, "Left Trigger");
        await valueIs("hand-left-trigger", "60", "Left Trigger to read 60");
        await B.slide(triggers[1], 100, "Right Trigger");
        await valueIs("hand-right-trigger", "100", "Right Trigger to read 100");
        await B.slide(triggers[0], 0, "Left Trigger");
        await B.slide(triggers[1], 0, "Right Trigger");
        out.records.push({ file: VIEW, line: 275, check: "Left Trigger and Right Trigger moved set their values, read on a fresh connection" });
        var toggles = qa(".ex-pl-toggle", test);
        check(toggles.map(function (b) { return b.textContent; }).join(" ") === "A B X Y LB RB LS RS Back Start Guide", "the eleven buttons in their order");
        for (var i = 0; i < toggles.length; i++) {
            B.step("the button " + toggles[i].textContent);
            var key = "hand-" + toggles[i].textContent.toLowerCase();
            await realClick(toggles[i], toggles[i].textContent);
            await B.waitFor(function () { return setting(key).Value === "true" && toggles[i].getAttribute("aria-pressed") === "true"; }, 5000, toggles[i].textContent + " down");
            await realClick(toggles[i], toggles[i].textContent);
            await B.waitFor(function () { return setting(key).Value === "false" && toggles[i].getAttribute("aria-pressed") === "false"; }, 5000, toggles[i].textContent + " up");
        }
        out.records.push({ file: VIEW, line: 294, check: "each of the eleven buttons pressed with the mouse holds its button down on the box, and pressed again lets it go" });

        B.step("Reset All");
        var all = q(".reset-all", test);
        check(all.textContent === W.resetAll && all.title === "Reset " + W.test, "Reset All or its tooltip differs");
        await realClick(all, "the Test Controller's Reset All");
        await B.waitFor(function () {
            return setting("moves").Value === "both" && setting("move-time").Value === "4" && setting("rest-time").Value === "2" && setting("press-buttons").Value === "true"
                && setting("press-navigation").Value === "false" && setting("turn-dpad").Value === "false" && setting("press-time").Value === "250"
                && setting("controllers").Value === "1" && setting("by-hand").Value === "false";
        }, 8000, "every setting back at its default");
        check(qa(".ex-pl-label.changed", test).length === 0, "a name stays in ember after Reset All");
        out.records.push({ line: 3729, check: "Reset All, with Reset Test Controller as its tooltip, puts every one of its settings back to its default" });
        await realClick(resetOf(W.test, test), "the Test Controller's reset");
        await B.waitFor(function () { return e().TestControllerOn === false && rowsNamed(W.test).length === 0; }, 8000, "the Test Controller off and its row gone");
        out.records.push({ line: 3724, check: "the reset beside the Test Controller's switch sends ResetSettingCommand with TestControllerOn: off, and its row leaves the list" });
        await realClick(q(".fold-head", test), "the Test Controller's line");
        await B.waitFor(function () { return !test.classList.contains("expanded"); }, 3000, "the card to close");
        out.notes.push("proved ExtrasPage.xaml 3712: the Test Controller's line opens and closes its settings, and its state line stands under its name either way");

        // -- Replay --
        B.step("Replay");
        var rp = card(W.replay), open = q(".ex-pl-open", rp);
        check(summary(W.replay) === W.replayLine, "Replay's line differs from PadForge's");
        check(!shows(open), "Open a Recording shows while Replay is off");
        await switchTo(inputOf(W.replay, rp).closest("label"), "ReplayOn", true, "Replay's switch");
        await B.waitFor(function () { return shows(open) && open.textContent === W.open; }, 3000, "Open a Recording");
        out.records.push({ line: 3757, check: "Replay's switch pressed with the mouse sets ReplayOn, read on a fresh connection, and Open a Recording shows while it is on" });
        if (!rp.classList.contains("expanded")) await realClick(q(".fold-head", rp), "Replay's line");
        await B.waitFor(function () { return rp.classList.contains("expanded"); }, 3000, "Replay's card to open");
        var rows = qa(".setting-row", rp);
        check(q(".ex-pl-said", rows[0]).textContent === W.noFile && !shows(rows[1]) && !shows(rows[2]), "with no recording open the card shows more than its name row");
        out.records.push({ line: 3766, check: "Replay's line opens its card, whose Recording row says that no recording is open, with neither Playback nor Repeat under it" });

        B.step("a file that is no recording");
        answerPicker(new File(["not a recording\n"], "notes.log", { type: "text/plain" }));
        await realClick(open, W.open);
        var notice = await B.waitFor(function () { var d = settings().ConfirmDialog; return d && typeof d === "object" && d; }, 10000, "PadForge's notice");
        await B.waitFor(function () { return document.body.textContent.indexOf("notes.log") >= 0; }, 5000, "the notice to name the file");
        M.invoke(notice, "Cancel");
        await B.waitFor(function () { return !settings().ConfirmDialog; }, 5000, "the notice to close");
        check(e().HasReplayFile === false, "a file that is no recording opened");

        B.step("a recording");
        await switchTo(inputOf(W.test, test).closest("label"), "TestControllerOn", true, "the Test Controller's switch");
        await B.waitFor(function () { return rowsNamed(W.test).length === 1; }, 8000, "the Test Controller's row");
        var file = await recording();
        await switchTo(inputOf(W.test, test).closest("label"), "TestControllerOn", false, "the Test Controller's switch");
        await B.waitFor(function () { return rowsNamed(W.test).length === 0; }, 8000, "the Test Controller's row to go");
        answerPicker(file);
        await realClick(open, W.open);
        await B.waitFor(function () { return e().HasReplayFile === true && shows(rows[1]) && shows(rows[2]); }, 15000, "the recording to open");
        await B.waitFor(function () { return q(".ex-pl-said", rows[0]).textContent === str(e().ReplayFileLine) && str(e().ReplayFileLine).indexOf(file.name) === 0; }, 5000, "the recording's name and length");
        await B.waitFor(function () { return rowsNamed(W.replayed).length === 1; }, 8000, "the recorded controller's row");
        out.records.push({ line: 3753, check: "Open a Recording opens the computer's file picker and posts the file. A recording made on the box opens with its name and length, and the device that made it comes online on the Devices page's list. A file that is no recording brings PadForge's notice, which names it" });
        out.notes.push("the recording's line: " + str(e().ReplayFileLine) + ", its position: " + str(e().ReplayPositionLine));

        B.step("Play and Stop");
        var play = q(".ex-pl-play", rows[1]), stop = q(".ex-pl-stop", rows[1]);
        check(play.textContent === W.play && stop.textContent === W.stop && !play.disabled && stop.disabled, "with nothing playing, Play is on and Stop rests");
        await realClick(play, W.play);
        await B.waitFor(function () { return e().IsReplayPlaying === true && play.disabled && !stop.disabled; }, 5000, "playing, with Play at rest and Stop on");
        var at0 = q(".ex-pl-at", rows[1]).textContent;
        await B.waitFor(function () { return q(".ex-pl-at", rows[1]).textContent !== at0; }, 5000, "the position to move");
        await realClick(stop, W.stop);
        await B.waitFor(function () { return e().IsReplayPlaying === false && !play.disabled && stop.disabled; }, 5000, "stopped");
        out.records.push({ line: 3784, check: "Play pressed with the mouse starts the playback, and rests while it runs, and the position beside it moves. Stop pressed with the mouse ends it, and rests while nothing plays" });
        await switchTo(inputOf(W.repeat, rp).closest("label"), "ReplayRepeat", true, "Repeat");
        await realClick(resetOf(W.repeat, rp), "Repeat's reset");
        await B.waitFor(function () { return e().ReplayRepeat === false; }, 8000, "Repeat's reset");
        out.records.push({ line: 3796, check: "Repeat pressed with the mouse sets ReplayRepeat, read on a fresh connection, and its reset sends ResetSettingCommand with ReplayRepeat: off" });
        await realClick(resetOf(W.replay, rp), "Replay's reset");
        await B.waitFor(function () { return e().ReplayOn === false && !shows(open) && rowsNamed(W.replayed).length === 0; }, 8000, "Replay off and its device gone");
        check(play.disabled && stop.disabled && shows(rows[1]), "with Replay off, Play and Stop do not both rest");
        out.records.push({ line: 3761, check: "the reset beside Replay's switch sends ResetSettingCommand with ReplayOn: off, its device leaves the list, and Play and Stop both rest" });
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
    } finally {
        HTMLAnchorElement.prototype.click = ownAnchorClick;
        HTMLInputElement.prototype.click = ownInputClick;
        try {
            var d = settings() && settings().ConfirmDialog;
            if (d && typeof d === "object") M.invoke(d, "Cancel");
            if (made) M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made.index });
            if (e() && e().$id !== undefined) {
                if (e().TestControllerSettings) M.invoke(e().TestControllerSettings, "ResetAllCommand");
                ["ReplayRepeat", "ReplayOn", "TestControllerOn", "EnablePlugins"].forEach(function (p) { M.set(e(), p, false); });
            }
            await B.sleep(500);
            if (mine) await B.dropRecording(home);
        } catch (e2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(e2 && e2.message || e2);
        }
    }
    return out;
})()
