// Checks the Settings page's frame and its Input group
// (Views/SettingsPage.xaml 247-325 and 771-1113, pages/settings.js) on a
// box.
//
// The first part only reads: the box's Settings view model and its
// commands, the three cards, the Polling Rate list's pick and note, and
// each switch and number against the box's own values. With "writes": true
// in --set the run then presses what a person presses: each group button,
// the search box with words whose rows PadForge's search
// (Controls/SettingSearch.cs) would show, Ctrl+F, each switch, each number,
// the Polling Rate list, its custom box and its reset, Test Notification
// while the box offers its call, and each card's Reset All, reading every
// write back on a fresh connection. A button or a letter applies the view
// on the page at once, before the box answers, so only the fresh connection
// shows that the box took the write. With "pick": true as well, Pick Again
// runs last. While an engine runs, the box then measures itself and saves
// the rate it picks, so the settings file differs by design
// (InputService.RatePick.cs 86-150), and with no engine the ask waits for
// the next start. The clean-up puts back each value the run changed, the
// words and the group the box held at the start, and reads them on a fresh
// connection. The notes give values, counts and words only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");
    var Kit = window.BoxPadKit;

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        InputEngine: "Input Engine",                                       // 1153
        KeyboardLayout: "Keyboard Layout",                                 // the box's own card
        AssignOffer: "Assignment Prompts",                                 // 5536
        BatteryNotify: "Battery Alerts",                                   // 5524
        AutoStart: "Auto-Start Engine on Launch",                          // 1156
        PollingRate: "Polling Rate (Unless a Profile Overrides It)",       // 1158
        Inactivity: "Inactivity Timeout",                                  // 4034
        OfferNew: "Offer New Devices to the Open Virtual Controller",      // 5538
        OfferEmpty: "Offer Any Connecting Device When the Open Virtual Controller Has No Devices", // 5540
        OfferHome: "Offer New Devices on Home",                            // 5542
        NotifyLow: "Notify When Battery Runs Low",                         // 5526
        Threshold: "Notify at or Below",                                   // 5527
        Vibrate: "Also Vibrate the Controller",                            // 5528
        Test: "Test Notification",                                         // 5529
        Repeat: "Repeat the Notice Every",                                 // 5531
        Full: "Notify When Fully Charged",                                 // 5532
        CustomBox: "Custom polling rate in hertz",                         // 7245
        NoneFormat: "No settings match \u201C{0}\u201D."                   // 1095
    };
    // The group buttons in their order (SettingsPage.xaml 287-311), Drivers
    // left out (the head of pages/settings.js), each with its unit's line.
    var GROUPS = [
        { key: "General", line: 287 }, { key: "Input", line: 292 },
        { key: "Hardware", line: 297 }, { key: "Data", line: 307 }
    ];
    // The members the run may change, put back in the clean-up.
    var KEPT = ["AutoStartEngine", "HmInactivityDestroyTimeoutSeconds", "AssignOfferNewDevice", "AssignOfferEmptySlot",
        "AssignOfferHome", "BatteryNotifyEnabled", "BatteryNotifyThreshold", "BatteryNotifyVibrate",
        "BatteryNotifyRepeatMinutes", "BatteryNotifyFull", "PollingPickHowShown"];

    var start = null, sets = null, ownSet = null, picked = false, recorded = {};

    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? JSON.stringify(v) : String(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function idOf(v) { return v && typeof v === "object" ? (v.$ref !== undefined ? v.$ref : v.$id) : null; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function page() { return document.getElementById("page-settings"); }
    function panel(key) {
        var at = GROUPS.map(function (g) { return g.key; }).indexOf(key);
        return qa(".st-groups > section.st-group")[at];
    }
    function button(key) {
        var at = GROUPS.map(function (g) { return g.key; }).indexOf(key);
        return qa(".st-group-list .st-group-button")[at];
    }
    function card(title) { return q('.st-card[data-card="' + title + '"]'); }
    function switchOf(label) { var i = q('input[type="checkbox"][aria-label="' + label + '"]'); return i && i.closest("label"); }
    function numberOf(label) { return q('span.st-number input.text-box[aria-label="' + label + '"]'); }
    function resetOf(label) { return q('button[data-setting-label="' + label + '"]'); }
    function resetAllOf(title) { var c = card(title); return c && q(".st-card-head .reset-all", c); }
    function search() { return q(".st-search .dv-search-input"); }
    function none() { return q(".st-none"); }
    function more() { var c = card(W.BatteryNotify); return c && q(".more-row.st-more", c); }
    function rateList() { return q("select.st-rate-list"); }

    // A leaf item a person sees: not hidden, under no hidden part, and in
    // an open fold when it is in one.
    function leafShows(it) {
        if (!shows(it)) return false;
        var f = it.closest(".more-row");
        return !f || f.classList.contains("expanded");
    }
    function shownLabels() {
        return qa(".st-groups .st-item").filter(function (it) { return !it.querySelector(".st-item") && leafShows(it); })
            .map(function (it) { var l = it.querySelector(".st-label"); return l ? l.textContent : "?"; });
    }

    // The box's value of a member after a write: the page's model first,
    // since the box answers each write it applies, then a fresh connection.
    async function boxReads(prop, want, what, same) {
        same = same || function (a, b) { return a === b; };
        await B.waitFor(function () { return same(vm()[prop], want); }, 8000, prop + " " + text(want) + " on the page's model " + what);
        var f = await B.fresh();
        var got = f.get(vm().$id, prop);
        if (!same(got, want)) throw new Error("a fresh connection reads " + prop + " " + text(got) + ", not " + text(want) + ", " + what);
        return f;
    }
    function sameRef(a, b) { return idOf(a) !== null && idOf(a) === idOf(b); }

    // The sets the page sends on the Settings object, heard as the page
    // sends them (Source.set looks the model's set up on each call).
    function hearSets() {
        ownSet = M.set;
        sets = [];
        M.set = function (obj, prop, value) {
            if (obj && vm() && obj.$id === vm().$id) sets.push({ prop: prop, value: value });
            return ownSet.apply(this, arguments);
        };
    }

    async function typeKeep(input, words, what) {
        B.reachable(input, what);
        input.focus();
        for (var i = 0; i < words.length; i++) {
            input.value += words[i];
            input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: words[i] }));
            await B.sleep(40);
        }
    }

    // The words of a search, typed a letter at a time: each letter goes to
    // SettingsSearchText (TwoWay, PropertyChanged), and the box holds the
    // whole words after the last.
    async function searchFor(words, how) {
        var input = search();
        if (how === "keep") await typeKeep(input, words, "the search box");
        else await B.typeLive(input, words, "the search box", 40);
        await boxReads("SettingsSearchText", words, "after typing " + text(words));
    }
    async function searchCleared(how) {
        var input = search();
        if (how === "escape") {
            var taken = await B.press(input, "Escape", "the search box");
            if (!taken) throw new Error("Escape in the search box was not taken");
        } else {
            var clear = q(".st-search .dv-search-clear");
            if (clear.hidden) throw new Error("the clear button is hidden with text in the focused box");
            B.click(clear, "the search box's clear button");
            if (document.activeElement !== input) throw new Error("the clear button left the keyboard off the box");
        }
        if (input.value !== "") throw new Error("the search box holds " + text(input.value) + " after " + how);
        await boxReads("SettingsSearchText", "", "after " + how);
    }
    function expectShown(want, what) {
        var got = shownLabels();
        if (JSON.stringify(got) !== JSON.stringify(want))
            throw new Error(what + " shows rows " + JSON.stringify(got) + ", not " + JSON.stringify(want));
    }
    function expectHeadings(keys, what) {
        GROUPS.forEach(function (g) {
            var h = q("h2.st-heading", panel(g.key)), on = keys.indexOf(g.key) >= 0;
            if (shows(h) !== on) throw new Error(what + (on ? " hides" : " shows") + " the " + g.key + " heading");
        });
        var first = keys.length ? q("h2.st-heading", panel(keys[0])) : null;
        if (first && !first.classList.contains("st-first")) throw new Error(what + ": the first heading has room over it");
    }
    function expectNoButtonChecked(what) {
        qa(".st-group-list .st-group-button").forEach(function (b) {
            if (b.classList.contains("checked") || b.getAttribute("aria-checked") !== "false")
                throw new Error(what + " leaves a group button checked");
        });
    }

    async function pressGroup(g) {
        B.step(g.key + "'s button");
        var b = button(g.key);
        if (b.classList.contains("checked")) throw new Error(g.key + "'s button is checked before its press");
        var before = sets.length;
        B.click(b, g.key + "'s button");
        var mine = sets.slice(before).map(function (s) { return s.prop + "=" + text(s.value); });
        if (JSON.stringify(mine) !== JSON.stringify(["SettingsSearchText=\"\"", "SelectedSettingsGroup=" + text(g.key)]))
            throw new Error(g.key + "'s button sent " + JSON.stringify(mine));
        var f = await boxReads("SelectedSettingsGroup", g.key, "after " + g.key + "'s button");
        if (f.get(vm().$id, "SettingsSearchText") !== "") throw new Error("a fresh connection holds words after " + g.key + "'s button");
        GROUPS.forEach(function (o) {
            if (!panel(o.key).hidden !== (o.key === g.key)) throw new Error(g.key + "'s button " + (o.key === g.key ? "hides" : "shows") + " the " + o.key + " group");
            var on = button(o.key).classList.contains("checked");
            if (on !== (o.key === g.key)) throw new Error(g.key + "'s button leaves " + o.key + "'s " + (on ? "checked" : "unchecked"));
        });
        if (recorded[g.key]) return;
        recorded[g.key] = true;
        out.records.push({ line: g.line, check: g.key + "'s button, pressed while another group showed, sends SettingsSearchText \"\" and SelectedSettingsGroup "
            + g.key + ": the box holds " + g.key + " and no words, read on a fresh connection, and the page shows that group alone with its button checked" });
    }

    async function flip(label, prop, line, what) {
        B.step(label);
        var before = vm()[prop];
        if (typeof before !== "boolean") throw new Error(prop + " is not a bool on the box");
        B.click(switchOf(label), label + "'s switch");
        await boxReads(prop, !before, "after " + label + "'s switch");
        if (q("input", switchOf(label)).checked !== !before) throw new Error(label + "'s switch shows " + (before ? "on" : "off") + " after its press");
        if (line) out.records.push({ line: line, check: "the switch " + label + (what ? ", " + what + "," : "") + " sets " + prop + " " + before + " to " + !before
            + ", read on a fresh connection, and shows it" });
        return !before;
    }

    async function typeNumber(label, prop, value) {
        var input = numberOf(label);
        await B.typeThenLeave(input, String(value), label);
        await boxReads(prop, value, "after typing " + value + " in " + label);
        if (input.value !== String(value)) throw new Error(label + " shows " + text(input.value) + " after " + value);
    }
    async function stepNumber(label, prop, key, want) {
        var input = numberOf(label);
        await B.press(input, key, label);
        await boxReads(prop, want, "after " + key + " in " + label);
        await B.waitFor(function () { return input.value === String(want); }, 3000, label + " to show " + want);
    }

    try {
        if (!B || !M || !Kit) throw new Error("the kit, the page's kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);

        // -- What the page shows of the box, read only --
        var s = await B.waitFor(function () { return vm() && card(W.BatteryNotify) && vm(); }, 20000, "the box's Settings and the page's cards");
        var commands = list(s.$commands);
        ["ResetSettingCommand", "ResetCardCommand", "TogglePollingPickHowCommand", "PickPollingRateAgainCommand"].forEach(function (c) {
            if (commands.indexOf(c) < 0) throw new Error("the box's Settings offers no " + c);
        });
        var testOffered = commands.indexOf("TestBatteryNotify_Click") >= 0;
        var titles = qa(".st-card", panel("Input")).map(function (c) { return c.getAttribute("data-card"); });
        if (JSON.stringify(titles) !== JSON.stringify([W.InputEngine, W.KeyboardLayout, W.AssignOffer, W.BatteryNotify]))
            throw new Error("the Input group's cards are " + JSON.stringify(titles));
        var g0 = typeof s.SelectedSettingsGroup === "string" ? s.SelectedSettingsGroup : "";
        var q0 = typeof s.SettingsSearchText === "string" ? s.SettingsSearchText : "";
        out.notes.push("the box held the group " + text(g0) + " and the words " + text(q0) + " at the start");
        if (!q0) {
            // The box's group shows, General for none, and a group the page
            // leaves out (Drivers) shows nothing.
            var keys0 = GROUPS.map(function (g) { return g.key; });
            var expect = !g0 ? ["General"] : keys0.indexOf(g0) >= 0 ? [g0] : [];
            var showing = GROUPS.filter(function (g) { return !panel(g.key).hidden; }).map(function (g) { return g.key; });
            if (JSON.stringify(showing) !== JSON.stringify(expect)) throw new Error("the page shows the groups " + JSON.stringify(showing) + " on the box's " + text(g0));
        }
        // The list's pick is the box's own entry, found by the object.
        var choices = list(s.PollingRateChoices), sel = rateList();
        var at = choices.indexOf(s.SelectedPollingRateChoice);
        if (at < 0) throw new Error("the Polling Rate list holds no entry the box picked");
        if (sel.selectedIndex !== at) throw new Error("the Polling Rate list picks " + sel.selectedIndex + ", not the box's " + at);
        if (!B.comboShows(sel) || B.comboShows(sel).indexOf(s.SelectedPollingRateChoice.Name) < 0)
            throw new Error("the Polling Rate box does not show the box's entry");
        out.notes.push("the Polling Rate list holds " + choices.length + " entries and shows the box's " + text(s.SelectedPollingRateChoice.Name)
            + " at " + s.PollingRateHz + " Hz, custom " + s.PollingRateIsCustom);
        var runs = qa(".st-pick-note > span").map(function (x) { return x.textContent; });
        if (JSON.stringify(runs) !== JSON.stringify([s.PollingPickLead || "", s.PollingPickBold || "", s.PollingPickTrail || ""]))
            throw new Error("the note under Polling Rate differs from the box's three runs");
        out.notes.push("the note reads " + text(runs.join("")) + ", measuring " + s.PollingPickMeasuring + ", picking " + s.PollingRatePicking
            + ", links " + s.PollingPickLinksShown + ", how link " + s.PollingPickHowLinkShown);
        [[W.AutoStart, "AutoStartEngine"], [W.OfferNew, "AssignOfferNewDevice"], [W.OfferEmpty, "AssignOfferEmptySlot"],
         [W.OfferHome, "AssignOfferHome"], [W.NotifyLow, "BatteryNotifyEnabled"], [W.Vibrate, "BatteryNotifyVibrate"],
         [W.Full, "BatteryNotifyFull"]].forEach(function (p) {
            var sw = switchOf(p[0]);
            if (!sw) throw new Error("no switch " + p[0]);
            if (q("input", sw).checked !== (s[p[1]] === true)) throw new Error(p[0] + "'s switch differs from the box's " + p[1]);
        });
        [[W.Inactivity, "HmInactivityDestroyTimeoutSeconds"], [W.Threshold, "BatteryNotifyThreshold"],
         [W.Repeat, "BatteryNotifyRepeatMinutes"]].forEach(function (p) {
            var input = numberOf(p[0]);
            if (!input) throw new Error("no number box " + p[0]);
            if (input.value !== String(s[p[1]])) throw new Error(p[0] + " shows " + text(input.value) + ", not the box's " + s[p[1]]);
        });
        // Found by its words: Update Now in the General group, drawn above
        // Input, is a card button as well.
        var test = Array.prototype.filter.call(document.querySelectorAll(".st-card .st-button"),
            function (b) { return b.textContent.trim() === W.Test; })[0];
        if (!test) throw new Error("no Test Notification button");
        if (!testOffered && !test.disabled) throw new Error("Test Notification is enabled with no command on the box");
        if (testOffered && test.disabled !== (s.BatteryNotifyEnabled !== true))
            throw new Error("Test Notification is " + (test.disabled ? "disabled" : "enabled") + " with BatteryNotifyEnabled " + s.BatteryNotifyEnabled);
        if (testOffered) out.notes.push("the box offers TestBatteryNotify_Click, and Test Notification follows BatteryNotifyEnabled");
        else out.skipped.push({ line: 1051, why: "Test Notification stays disabled: the box does not offer TestBatteryNotify_Click (SettingsPage.xaml.cs 274-275) yet" });
        out.notes.push("read only: the page shows the box's three Input cards, its list pick, its note and each switch and number");

        if (args.writes) {
            start = {};
            KEPT.forEach(function (k) { start[k] = s[k]; });
            start.PollingRateHz = s.PollingRateHz;
            start.PollingRateIsCustom = s.PollingRateIsCustom;
            hearSets();

            // -- The group buttons (287-311) --
            var keys = GROUPS.map(function (g) { return g.key; });
            var i0 = keys.indexOf(g0), order = [];
            for (var k = 1; k <= keys.length; k++) order.push(keys[(Math.max(i0, -1) + k + keys.length) % keys.length]);
            if (i0 < 0) order = keys.slice();
            if (order[order.length - 1] !== "Input") order.push("Input");
            if (q0) {
                // Words on the box: the first press clears them.
                out.notes.push("the run began with words on the box");
            }
            for (var j = 0; j < order.length; j++) await pressGroup(GROUPS[keys.indexOf(order[j])]);
            // A press on the checked button sends nothing (a RadioButton that
            // is checked raises no Checked).
            var n = sets.length;
            B.click(button("Input"), "Input's checked button");
            await B.sleep(300);
            if (sets.length !== n) throw new Error("a press on the checked button sent " + (sets.length - n) + " writes");
            await B.press(button("Input"), "ArrowDown", "Input's button");
            if (document.activeElement !== button("Hardware")) throw new Error("ArrowDown on Input's button did not move the keyboard to Hardware's");
            out.notes.push("a press on the checked Input button sent nothing, and ArrowDown moved the keyboard to Hardware's button");

            // -- The search (262) and the line that no setting matches (317) --
            B.step("the search");
            await searchFor("vibrate");
            expectShown([W.Vibrate], "\"vibrate\"");
            expectHeadings(["Input"], "\"vibrate\"");
            expectNoButtonChecked("\"vibrate\"");
            if (!more().classList.contains("expanded")) throw new Error("\"vibrate\" left More closed over its row");
            if (shows(none())) throw new Error("\"vibrate\" shows the none line");
            await searchCleared("escape");
            if (more().classList.contains("expanded")) throw new Error("More stayed open after the search ended");
            if (!button("Input").classList.contains("checked") || panel("Input").hidden) throw new Error("the end of the search did not bring back Input");
            if (shownLabels().indexOf(W.NotifyLow) < 0) throw new Error("the end of the search left Battery Alerts' rows hidden");

            await searchFor("destroyed", "keep");
            expectShown([W.Inactivity], "\"destroyed\", a word of the row's tooltip alone");
            await searchCleared("clear");

            await searchFor("background");
            expectShown([W.AutoStart, W.PollingRate, W.Inactivity], "\"background\", a word of Input Engine's Terms");
            expectHeadings(["Input"], "\"background\"");
            await searchCleared("escape");

            var padded = "  zzqx  ";
            await searchFor(padded);
            expectShown([], "\"zzqx\"");
            expectHeadings([], "\"zzqx\"");
            var want = W.NoneFormat.replace("{0}", "zzqx");
            if (!shows(none()) || none().textContent !== want) throw new Error("the none line reads " + text(none().textContent) + ", shown " + shows(none()));
            out.records.push({ line: 317, check: "with \"  zzqx  \" typed, which no row matches, the box holds the words as typed, read on a fresh connection, and the line shows "
                + "Settings_SearchNone_Format over the words trimmed to zzqx, every group and heading hidden" });
            await searchCleared("escape");
            if (shows(none())) throw new Error("the none line stayed after the search ended");
            out.records.push({ line: 262, check: "the search box writes SettingsSearchText a letter at a time: \"vibrate\" shows Also Vibrate the Controller alone under the Input heading with More opened for it, "
                + "\"destroyed\" the Inactivity Timeout row by its tooltip, and \"background\" Input Engine's three rows by the card's Terms, each read on a fresh connection. "
                + "Escape and the clear button empty it. The box then holds \"\", More closes and Input shows again with its button checked" });

            // Ctrl+F (Page_PreviewKeyDown): the keyboard to the box, its words
            // selected, so a letter replaces them.
            B.step("Ctrl+F");
            await searchFor("battery");
            var away = resetAllOf(W.BatteryNotify);
            away.focus();
            var keyDown = new KeyboardEvent("keydown", { key: "f", code: "KeyF", ctrlKey: true, bubbles: true, cancelable: true });
            away.dispatchEvent(keyDown);
            var input = search();
            if (!keyDown.defaultPrevented) throw new Error("Ctrl+F was left to the browser");
            if (document.activeElement !== input) throw new Error("Ctrl+F left the keyboard off the search box");
            await B.sleep(50);
            if (input.selectionStart !== 0 || input.selectionEnd !== input.value.length) throw new Error("Ctrl+F did not select the search box's words");
            if (!document.execCommand("insertText", false, "x")) throw new Error("the search box took no typing");
            await boxReads("SettingsSearchText", "x", "after Ctrl+F and x");
            out.records.push({ line: 1, check: "Ctrl+F on the page, with \"battery\" in the search box and the keyboard on Battery Alerts' Reset All, puts the keyboard in the box with its words selected, "
                + "so a letter replaces them: SettingsSearchText \"battery\" to \"x\", read on a fresh connection" });
            await searchCleared("escape");

            // -- Input Engine (777-946) --
            B.step("Input Engine");
            var sw0 = await flip(W.AutoStart, "AutoStartEngine", 796);
            await typeNumber(W.Inactivity, "HmInactivityDestroyTimeoutSeconds", 61);
            await stepNumber(W.Inactivity, "HmInactivityDestroyTimeoutSeconds", "ArrowUp", 62);
            out.records.push({ line: 932, check: "Inactivity Timeout typed 61 and left: HmInactivityDestroyTimeoutSeconds to 61, then ArrowUp steps it to 62, each read on a fresh connection and shown in the box" });

            // The list: a level, Custom Rate with a rate typed, the row's reset.
            var levels = list(vm().PollingRateChoices).filter(function (c) { return c && !c.IsSeparator && !c.IsCustom && !c.IsGlobal && typeof c.Hz === "number"; });
            var hz0 = vm().PollingRateHz;
            var lower = levels.filter(function (c) { return c.Hz < hz0; });
            var level = lower.length ? lower[lower.length - 1] : levels.filter(function (c) { return c.Hz > hz0; })[0];
            if (!level) throw new Error("the list holds no other level");
            var words = await B.comboPick(rateList(), function (o) { return list(vm().PollingRateChoices)[+o.value] === level; }, "Polling Rate");
            await boxReads("PollingRateHz", level.Hz, "after picking " + text(words));
            await boxReads("SelectedPollingRateChoice", level, "after picking a level", sameRef);
            var custom = list(vm().PollingRateChoices).filter(function (c) { return c && c.IsCustom; })[0];
            if (!custom) throw new Error("the list holds no Custom Rate");
            // Custom Rate picked by another browser while this page shows
            // another group: the row takes its lines when it shows again.
            var box = numberOf(W.CustomBox), row = rateList().closest(".setting-row");
            function rateHolds(at) {
                return B.rowHolds(row, [".st-label", ".ui-combo", ".st-rate-box", ".st-rate-ms", ".quiet-reset"].map(function (sel) { return q(sel, row); }), "Polling Rate at " + at);
            }
            B.click(button("Hardware"), "Hardware's button");
            await B.waitFor(function () { return !shows(row); }, 3000, "Input's group to close");
            ownSet.call(M, vm(), "SelectedPollingRateChoice", custom);
            await boxReads("PollingRateIsCustom", true, "after another browser's pick");
            B.click(button("Input"), "Input's button");
            await B.waitFor(function () { return shows(box); }, 3000, "the custom box to show");
            await rateHolds("the page's own width");
            await B.comboPick(rateList(), function (o) { return list(vm().PollingRateChoices)[+o.value] === level; }, "Polling Rate");
            await boxReads("PollingRateIsCustom", false, "after picking a level again");
            await B.comboPick(rateList(), function (o) { return list(vm().PollingRateChoices)[+o.value] === custom; }, "Polling Rate");
            await boxReads("PollingRateIsCustom", true, "after picking Custom Rate");
            await B.waitFor(function () { return shows(box); }, 3000, "the custom box to show");
            await typeNumber(W.CustomBox, "PollingRateCustomHz", 750);
            await boxReads("PollingRateHz", 750, "after 750 in the custom box");
            var ms = q(".st-rate-ms"), msWords = ms ? ms.textContent : null;
            if (msWords !== Kit.rateInterval("750", 750, "ms")) throw new Error("the time between passes reads " + text(msWords));
            for (var wide of [1024, 412, 320]) {
                await B.viewSize(wide, 900);
                await rateHolds(wide);
                if (wide < 640 && q(".st-rate-box", row).getBoundingClientRect().top < q(".ui-combo", row).getBoundingClientRect().bottom - 1)
                    throw new Error("Polling Rate at " + wide + ": the custom rate does not stand under its list");
            }
            await B.viewSize();
            out.records.push({ line: 827, check: "Polling Rate with a custom rate, picked here and by another browser while Hardware's group shows: at the page's own width, 1024, 412 and 320 "
                + "its label, list, box, interval and reset stand inside the row and clear of each other, as a fresh look of the row lays them, and at 412 and 320 the custom rate stands under the list" });
            B.click(resetOf(W.PollingRate), "Polling Rate's reset");
            await boxReads("PollingRateIsCustom", false, "after Polling Rate's reset");
            var hzReset = vm().PollingRateHz;
            if (shows(box)) throw new Error("the custom box stayed after the reset");
            out.records.push({ line: 827, check: "the Polling Rate list picks " + text(words) + ": PollingRateHz " + hz0 + " to " + level.Hz + " and SelectedPollingRateChoice that entry. Custom Rate sets PollingRateIsCustom "
                + "and shows the box, where 750 sets PollingRateHz 750 with " + text(msWords) + " beside it. The row's reset sends ResetSettingCommand: custom off and PollingRateHz "
                + hzReset + ", each read on a fresh connection" });

            // Reset All (784) with the switch, the number and the rate moved.
            await B.comboPick(rateList(), function (o) { return list(vm().PollingRateChoices)[+o.value] === level; }, "Polling Rate");
            await boxReads("PollingRateHz", level.Hz, "before Input Engine's Reset All");
            B.click(resetAllOf(W.InputEngine), "Input Engine's Reset All");
            await boxReads("AutoStartEngine", true, "after Input Engine's Reset All");
            await boxReads("HmInactivityDestroyTimeoutSeconds", 60, "after Input Engine's Reset All");
            var f1 = await boxReads("PollingRateHz", hzReset, "after Input Engine's Reset All");
            if (f1.get(vm().$id, "EnablePollingOnFocusLoss") !== true) throw new Error("Reset All left EnablePollingOnFocusLoss off");
            out.records.push({ line: 784, check: "Input Engine's Reset All, with Auto-Start " + sw0 + ", the timeout 62 and the rate " + level.Hz + ", sends ResetCardCommand InputEngine: AutoStartEngine true, "
                + "HmInactivityDestroyTimeoutSeconds 60, PollingRateHz " + hzReset + " and EnablePollingOnFocusLoss true, read on a fresh connection" });

            // -- Assignment Prompts (953-1003) --
            B.step("Assignment Prompts");
            await flip(W.OfferNew, "AssignOfferNewDevice", 971);
            await flip(W.OfferEmpty, "AssignOfferEmptySlot", 982);
            await flip(W.OfferHome, "AssignOfferHome", 994);
            B.click(resetAllOf(W.AssignOffer), "Assignment Prompts' Reset All");
            await boxReads("AssignOfferNewDevice", true, "after Assignment Prompts' Reset All");
            await boxReads("AssignOfferEmptySlot", true, "after Assignment Prompts' Reset All");
            await boxReads("AssignOfferHome", true, "after Assignment Prompts' Reset All");
            out.records.push({ line: 959, check: "Assignment Prompts' Reset All sends ResetCardCommand AssignmentPrompts: its three offers true, read on a fresh connection, and the switches show it" });

            // -- Battery Alerts (1009-1110) --
            B.step("Battery Alerts");
            var low = await flip(W.NotifyLow, "BatteryNotifyEnabled");
            function dependents() {
                var parts = [numberOf(W.Threshold), q("input", switchOf(W.Vibrate)), numberOf(W.Repeat)];
                if (testOffered) parts.push(test);
                return parts.map(function (x) { return !x.disabled; });
            }
            if (low) throw new Error("Notify When Battery Runs Low was off at the start");
            if (dependents().some(Boolean)) throw new Error("the threshold, the test, the vibration or the repeat stayed enabled with the notice off");
            await flip(W.NotifyLow, "BatteryNotifyEnabled");
            if (!dependents().every(Boolean)) throw new Error("the threshold, the test, the vibration or the repeat stayed disabled with the notice on");
            out.records.push({ line: 1028, check: "the switch Notify When Battery Runs Low sets BatteryNotifyEnabled true to false and back, read on a fresh connection. "
                + "The threshold, " + (testOffered ? "Test Notification, " : "") + "Also Vibrate the Controller and the repeat are disabled while it is off" });
            var th0 = vm().BatteryNotifyThreshold, th1 = th0 === 20 ? 25 : 20;
            await typeNumber(W.Threshold, "BatteryNotifyThreshold", th1);
            await stepNumber(W.Threshold, "BatteryNotifyThreshold", "ArrowDown", th1 - 1);
            out.records.push({ line: 1038, check: "Notify at or Below typed " + th1 + " and left: BatteryNotifyThreshold " + th0 + " to " + th1 + ", then ArrowDown steps it to "
                + (th1 - 1) + ", each read on a fresh connection and shown in the box" });

            // Test Notification (1050-1063): PadForge's notice at the
            // threshold for the first online device, or Controller with none
            // (Battery_LowText_Format and Battery_UnnamedController,
            // Strings.resx 5522-5523), on the status line, which the page
            // shows on its message line.
            if (testOffered) {
                var main = M.root().Main, notice = new RegExp("^(.+): " + (th1 - 1) + "% battery remaining$");
                var asked = B.asks(["TestBatteryNotify_Click"]);
                B.click(test, "Test Notification");
                var noticeWords = await B.waitFor(function () { var m = notice.exec(main.StatusText || ""); return m && m[0]; }, 8000, "the notice on the box's status line");
                var named = notice.exec(noticeWords)[1];
                var sent = asked.stop();
                if (sent.length !== 1 || sent[0].arg !== undefined) throw new Error("Test Notification sent " + sent.length + " calls, not one with no arg");
                var f4 = await B.fresh();
                if (f4.get(main.$id, "StatusText") !== noticeWords) throw new Error("a fresh connection reads another status line after Test Notification");
                var msgLine = document.getElementById("message-line");
                if (!msgLine || msgLine.hidden || msgLine.textContent !== noticeWords) throw new Error("the message line does not show the notice");
                out.notes.push("Test Notification named " + (named === "Controller" ? "Controller, no device being online" : "a device") + " in the notice");
                out.records.push({ line: 1051, check: "Test Notification sends TestBatteryNotify_Click with no arg: the box's status line reads the low-battery notice at the threshold, "
                    + (th1 - 1) + "%, read on a fresh connection, and the page's message line shows it" });
            }
            B.click(q(".fold-head", more()), "Battery Alerts' More");
            await B.waitFor(function () { return more().classList.contains("expanded"); }, 2000, "More to open");
            await flip(W.Vibrate, "BatteryNotifyVibrate", 1072, "under More");
            var rp0 = vm().BatteryNotifyRepeatMinutes, rp1 = rp0 === 5 ? 7 : 5;
            await typeNumber(W.Repeat, "BatteryNotifyRepeatMinutes", rp1);
            out.records.push({ line: 1083, check: "Repeat the Notice Every typed " + rp1 + " and left under More: BatteryNotifyRepeatMinutes " + rp0 + " to " + rp1
                + ", read on a fresh connection and shown in the box" });
            await flip(W.Full, "BatteryNotifyFull", 1098, "under More");
            B.click(resetAllOf(W.BatteryNotify), "Battery Alerts' Reset All");
            await boxReads("BatteryNotifyThreshold", 15, "after Battery Alerts' Reset All");
            await boxReads("BatteryNotifyVibrate", false, "after Battery Alerts' Reset All");
            await boxReads("BatteryNotifyRepeatMinutes", 0, "after Battery Alerts' Reset All");
            await boxReads("BatteryNotifyFull", false, "after Battery Alerts' Reset All");
            await boxReads("BatteryNotifyEnabled", true, "after Battery Alerts' Reset All");
            out.records.push({ line: 1016, check: "Battery Alerts' Reset All, with the threshold " + (th1 - 1) + ", the vibration " + !start.BatteryNotifyVibrate
                + ", the repeat " + rp1 + " and the full notice " + !start.BatteryNotifyFull + ", sends ResetCardCommand BatteryAlerts: "
                + "BatteryNotifyEnabled true, BatteryNotifyThreshold 15, BatteryNotifyVibrate false, BatteryNotifyRepeatMinutes 0 and BatteryNotifyFull false, read on a fresh connection" });

            // -- How It Was Picked, while the box holds a pick --
            if (vm().PollingPickHowLinkShown === true) {
                B.click(q(".st-pick-how-link"), "How It Was Picked");
                await boxReads("PollingPickHowOpen", true, "after How It Was Picked");
                await B.waitFor(function () { return shows(q(".st-pick-how")); }, 3000, "the how to show");
                var cells = qa(".st-pick-rows > .st-pick-cell").length;
                if (cells !== 3 * list(vm().PollingPickRows).length) throw new Error("the how's table holds " + cells + " cells for " + list(vm().PollingPickRows).length + " rows");
                B.click(q(".st-pick-how-link"), "Hide How It Was Picked");
                await boxReads("PollingPickHowOpen", false, "after Hide How It Was Picked");
                out.notes.push("How It Was Picked opened the how with " + list(vm().PollingPickRows).length + " rows and closed it, read on a fresh connection");
            } else {
                out.notes.push("the box holds no pick, so How It Was Picked is hidden");
            }

            // -- Leaving the page empties the search box (OnIsVisibleChanged) --
            B.step("the leave");
            await searchFor("battery");
            location.hash = "#/about";
            await boxReads("SettingsSearchText", "", "after the page was left");
            location.hash = "#/settings";
            await B.waitFor(function () { return card(W.BatteryNotify) && search() && search().value === "" && !panel("Input").hidden; }, 8000, "the page's return on Input with an empty search");
            out.notes.push("leaving the page with \"battery\" in the search box wrote \"\", read on a fresh connection, and the page came back on Input");

            // -- Pick Again, last: it saves a measured rate --
            if (args.pick) {
                B.step("Pick Again");
                var hearing = B.tap(vm().$id, ["PollingPickMeasuring", "PollingRatePicking"]);
                var again = qa(".st-pick-links .st-link").filter(function (b) { return !b.classList.contains("st-pick-how-link"); })[0];
                B.click(again, "Pick Again");
                picked = true;
                var barSeen = false, t0 = Date.now();
                await B.waitFor(function () {
                    var bar = q(".st-progress");
                    if (bar && shows(bar)) barSeen = true;
                    return Date.now() - t0 > 1500 && vm().PollingRatePicking === false;
                }, 30000, "the pick to end (PollingRatePicking false)").catch(function (e) {
                    out.notes.push("FINDING: the box's pick did not end in 30 s: picking " + vm().PollingRatePicking + ", measuring " + vm().PollingPickMeasuring);
                    throw e;
                });
                var heard = hearing.stop();
                var f2 = await B.fresh();
                out.notes.push("Pick Again: the box measured " + heard.filter(function (h) { return h.prop === "PollingPickMeasuring" && h.value === true; }).length
                    + " times, the bar showed " + barSeen + ", and afterward PollingRateHz " + f2.get(vm().$id, "PollingRateHz") + ", how link " + f2.get(vm().$id, "PollingPickHowLinkShown")
                    + ", note " + text(String(f2.get(vm().$id, "PollingPickLead") || "") + String(f2.get(vm().$id, "PollingPickBold") || "") + String(f2.get(vm().$id, "PollingPickTrail") || "")));
            }
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (start && vm()) {
                // The values the run changed, back as they were. A pick made
                // the rate its own on purpose.
                var put = [];
                KEPT.forEach(function (k) {
                    if (vm()[k] !== start[k] && start[k] !== undefined) { put.push(k); ownSet.call(M, vm(), k, start[k]); }
                });
                if (!picked && (vm().PollingRateHz !== start.PollingRateHz || vm().PollingRateIsCustom !== start.PollingRateIsCustom)) {
                    put.push("PollingRateHz");
                    M.invoke(vm(), "ResetSettingCommand", "PollingRateHz");
                }
                if (vm().SettingsSearchText) { put.push("SettingsSearchText"); ownSet.call(M, vm(), "SettingsSearchText", ""); }
                if (typeof g0 === "string" && g0 && vm().SelectedSettingsGroup !== g0) { put.push("SelectedSettingsGroup"); ownSet.call(M, vm(), "SelectedSettingsGroup", g0); }
                await B.sleep(1500);
                var f3 = await B.fresh(), id = vm().$id, off = [];
                KEPT.forEach(function (k) { if (start[k] !== undefined && f3.get(id, k) !== start[k]) off.push(k); });
                if (!picked && f3.get(id, "PollingRateHz") !== start.PollingRateHz) off.push("PollingRateHz");
                if (f3.get(id, "SettingsSearchText") !== "") off.push("SettingsSearchText");
                if (g0 && f3.get(id, "SelectedSettingsGroup") !== g0) off.push("SelectedSettingsGroup");
                out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                    + (off.length ? "these still changed: " + off.join(", ") : "every start value"));
                if (off.length) throw new Error("the clean-up left " + off.join(", ") + " changed");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        } finally {
            if (ownSet) M.set = ownSet;
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
