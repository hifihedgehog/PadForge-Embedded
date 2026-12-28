// Clicks the Devices page's Manage Voice Macros (pages/devices.js, the
// Settings card's device tools, DevicesPage.xaml 2778-2780 at b09a9a31c) and its dialog
// (pages/devices-record.js) on a box with a microphone that hears one phrase
// it knows and one sentence it does not, again and again. A stand-in for one
// is Linux's loopback sound card, whose one end is a microphone that hears
// what plays on its other end (tools/linux-probe/voice-say.sh).
// Pass the microphone's row with --set '{"mic": "its name"}'.
// The run checks:
// - Another row's card shows no Manage Voice Macros. The microphone's row
//   shows it, and its Test card shows Any Phrase.
// - Its click sends ManageVoicePhrases_Click, the box holds the dialog as the
//   Devices view model's RegisterVoicePhraseDialog, and the page shows it 560
//   wide with PadForge's title, the line under it, the microphone's symbol,
//   the line that listening is off, the two boxes with PadForge's
//   placeholders, the focus in the first, Register, no list, More open with
//   the three settings at their usual values, and Close alone in the foot.
// - A phrase registered before the speech model was loaded, with a word that
//   the model does not know, has the program's sentence under it once the
//   dialog opens again. With the model there, Register refuses such a phrase,
//   the line names the word, and the boxes keep what was typed.
// - Register adds the phrase under the name typed: the line reads PadForge's
//   words with the name, both boxes empty, the phrase box has the focus, and
//   the list and the Test card show it.
// - Enable Voice Macros turns listening on, and the line waits for speech.
//   The phrase said is heard: the sentence, the phrase in SemiBold, how sure
//   the recognizer was in the cold color, its row lit, and its rows on the
//   Test card lit. The sentence it does not know lights nothing, and its
//   confidence reads quiet.
// - The mode's picker and the confidence's slider reach the box, and each
//   setting's reset puts it back.
// - Enter in the name box registers a second phrase.
// - A phrase that is never heard has the box's sentence under it, read out
//   with its row, and no line while the box has none.
// - More closes and opens on the box and on the page.
// - While the dialog is open the box refuses a set outside it.
// - Remove takes a phrase off the list, the box and the Test card, and the
//   phrase box has the focus.
// - Close closes the dialog, and the focus goes back to the button. Opened
//   again, Escape closes it.
// Each step reads the box's values on a fresh connection too. The run needs a
// box with no phrase registered and listening off, and leaves it so. Copy the
// box's settings before the run and restore them after. Give box-click.py
// --limit 180.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var DLG = "Views/RegisterVoicePhraseDialog.xaml";
    var SAID = args.phrase || "open the map", NAMED = "PadForge map", OTHER = "raise the bridge";
    var OPENQ = String.fromCharCode(0x201C), CLOSEQ = String.fromCharCode(0x201D), RIGHTQ = String.fromCharCode(0x2019);

    // PadForge's words (Resources/Strings/Strings.resx at bb59658c8, by
    // line): 5547-5569, More 79, Remove 66 and Close 4674.
    var TOOL = "Manage Voice Macros", TITLE = "Voice Macros";
    var INTRO = "Say a phrase and it presses a button you can map. Every microphone PadForge can reach listens.";
    var OFF = "Listening is off. Turn it on under More.", IDLE = "Waiting for speech. Recognitions appear here with their confidence.";
    var DONE = "Registered " + OPENQ + "{0}." + CLOSEQ + " Say it to fire its button, and map it on a controller" + RIGHTQ + "s page.";
    var HEARD = ["Heard ", " on {1}"], IGNORED = ["Heard ", " on {1}. It was below the confidence floor, or the talk key was up."];
    var REGISTER = "Register", HEAD = "Phrases", MORE = "More", HINT = "Listening on or off, mode, confidence";
    var REMOVE = "Remove", CLOSE = "Close", ANY = "Any Phrase";
    var LABELS = ["Enable Voice Macros", "Listening", "Minimum Confidence"];
    // Import_Tr_UnknownInput with the first word that the model does not know.
    var STRANGE = "flurbnick gate", UNKNOWN = "PadForge does not recognize this input: flurbnick";
    var startHash = location.hash, picked0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function words(root, sel) { var t = q(sel, root); return t ? t.textContent : null; }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function engine() { var r = M.root(), l = r ? known(r.Live) : null; return l ? known(l.Engine) : null; }
    function dlg() { var d = devices(); return d ? known(d.RegisterVoicePhraseDialog) : null; }
    function dialogEl() { var d = q(".pr-dialog.rd-voice"); return shown(d) ? d : null; }
    function boxes() { return qa(".rd-phrase-row input", dialogEl()); }
    function register() { return q(".rd-register", dialogEl()); }
    function rows() { return qa(".rd-row", dialogEl()).filter(shown); }
    function settings() { return qa(".pr-dlg-more-site > .setting-row", dialogEl()); }
    function resetOf(i) { return q(".quiet-reset", settings()[i]); }
    function near(a, b) { return typeof a === "number" && Math.abs(a - b) < 0.006; }
    function rowElOf(row) {
        return qa("#page-devices .dv-row").filter(function (r) { return r.boxRowView && r.boxRowView.row === row; })[0] || null;
    }
    function tool() {
        return qa("#page-devices .dv-settings .dv-tools .dv-device-button").filter(function (b) { return shown(b) && b.textContent === TOOL; })[0] || null;
    }
    async function press(el, what) {
        B.reachable(el, what);
        var r = null, still = 0;
        await B.waitFor(function () {
            var now = el.getBoundingClientRect();
            still = r && now.left === r.left && now.top === r.top && now.width === r.width ? still + 1 : 0;
            r = now;
            return still >= 3;
        }, 5000, what + " to hold still");
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // What act does, heard as the one call NAME it sends to the dialog.
    async function heardOnce(name, what, act) {
        var d = dlg(), heard = B.asks([name]);
        try {
            await act();
            await B.waitFor(function () { return heard.got.length > 0; }, 4000, what + "'s call");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === d.$id, what + " sent " + heard.got.length + " calls");
        return heard.got[0];
    }

    // The Test card's rows of the phrases, as the page draws them and as the
    // box sends them.
    function drawn(vm) {
        var els = qa("#page-devices .dv-namedrow").filter(shown);
        return els.length === list(vm.VoicePhrases).length
            && list(vm.VoicePhrases).every(function (t, i) {
                return words(els[i], ".dv-namedname") === t.Name && words(els[i], ".dv-nameduid") === t.Uid
                    && els[i].classList.contains("lit") === (t.IsActive === true);
            });
    }
    function phrase(vm, name) { return list(vm.VoicePhrases).filter(function (t) { return t && t.Name === name; })[0] || null; }
    async function pick(vm, row, what) {
        if (vm.SelectedDevice === row && vm.PickedCount === 1) return;
        await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), what);
        await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, what + "'s pick");
    }
    async function open(vm) {
        var b = await B.waitFor(tool, 8000, TOOL);
        var heard = B.asks(["ManageVoicePhrases_Click"]);
        try {
            await press(b, TOOL);
            await B.waitFor(function () { return dlg() && dialogEl(); }, 8000, "the Voice Macros dialog");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === vm.$id, TOOL + " sent " + heard.got.length + " calls");
        return dialogEl();
    }
    // The live line as one plain sentence, with nothing on how sure.
    async function reads(sentence, what) {
        await B.waitFor(function () {
            var d = dlg(), el = dialogEl();
            return d && el && d.HeardTextText === sentence && words(el, ".rd-status") === sentence && d.HeardConfidenceText === ""
                && words(el, ".rd-sure") === "";
        }, 8000, what);
        check((await B.fresh()).get(dlg().$id, "HeardTextText") === sentence, what + " differs on a fresh connection");
    }
    // The phrases as [phrase, name] pairs, on the page and on the box.
    async function lists(vm, want, what) {
        await B.waitFor(function () {
            var d = dlg(), r = rows(), block = q(".rd-block", dialogEl());
            return d && d.PhrasesBlockVisible === want.length > 0 && shown(block) === want.length > 0
                && r.length === want.length && list(d.PhraseListItems).length === want.length
                && want.every(function (p, i) {
                    return list(d.PhraseListItems)[i].Phrase === p[0] && list(d.PhraseListItems)[i].Name === p[1]
                        && words(r[i], ".rd-row-name") === p[0] && words(r[i], ".rd-row-note") === p[1] && words(r[i], "button") === REMOVE;
                })
                && list(vm.VoicePhrases).map(function (t) { return t.Name; }).join("|") === [ANY].concat(want.map(function (p) { return p[1]; })).join("|")
                && drawn(vm);
        }, 8000, what);
        var fr = await B.fresh();
        var kept = list(fr.get(dlg().$id, "PhraseListItems")).map(function (t) { return t && t.$ref !== undefined ? fr.obj(t.$ref) : t; });
        check(kept.length === want.length && want.every(function (p, i) { return kept[i].Phrase === p[0] && kept[i].Name === p[1]; }),
            what + " differs on a fresh connection");
    }
    // The three settings as the box holds them and the page shows them.
    async function settled(want, what) {
        await B.waitFor(function () {
            var d = dlg(), s = settings();
            if (!d || s.length !== 3) return false;
            var sel = q("select", s[1]);
            return d.EnabledBoxIsChecked === want.on && q("input", s[0]).checked === want.on
                && d.ModeBoxSelectedIndex === want.mode && sel.selectedIndex === want.mode && B.comboShows(sel) === (want.mode ? "Push to Talk" : "Always")
                && near(d.ConfidenceSliderValue, want.sure) && near(parseFloat(q("input[type=range]", s[2]).value), want.sure)
                && d.ConfidenceTextText === want.sure.toFixed(2) && words(s[2], ".rd-floor") === want.sure.toFixed(2);
        }, 6000, what);
        var fr = await B.fresh(), d = dlg();
        check(fr.get(d.$id, "EnabledBoxIsChecked") === want.on && fr.get(d.$id, "ModeBoxSelectedIndex") === want.mode
            && near(fr.get(d.$id, "ConfidenceSliderValue"), want.sure), what + " differs on a fresh connection");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { var d = devices(); return d && Array.isArray(d.Devices); }, 20000, "the graph");
        check(!dlg(), "the run starts with Voice Macros open");
        location.hash = "#/devices";
        var vm = devices();
        picked0 = vm.SelectedDevice || null;
        var mic = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.DeviceTypeKey === "Microphone" && (!args.mic || r.DeviceName === args.mic) && rowElOf(r);
            })[args.at || 0];
        }, 20000, "the microphone's row");
        check(mic.ShowManageVoicePhrases === true, "the microphone's row does not take voice macros");

        // -- The button and the Test card --
        B.step("the button");
        var other = list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.ShowManageVoicePhrases !== true && rowElOf(r); })[0];
        if (other) {
            await pick(vm, other, "another row");
            await B.sleep(500);
            check(!tool(), TOOL + " shows on a row with no microphone");
        } else {
            out.notes.push("no other online row to compare with");
        }
        await pick(vm, mic, "the microphone's row");
        var b = await B.waitFor(function () { return vm.ShowDeviceTools === true && tool(); }, 10000, TOOL);
        check(!b.title, TOOL + " carries a tooltip PadForge's button has not");
        await B.waitFor(function () { return vm.ShowVoicePhrases === true && list(vm.VoicePhrases).length > 0 && drawn(vm); }, 6000, "the Test card's phrases");
        check(list(vm.VoicePhrases).length === 1 && list(vm.VoicePhrases)[0].Name === ANY, "the box holds a registered phrase, and the run needs one with none");

        // -- The dialog as it opens --
        B.step("open");
        var el = await open(vm), d = dlg();
        check(d.EnabledBoxIsChecked === false, "the box listens already, and the run needs one that does not");
        await reads(OFF, "the line of a dialog that does not listen");
        check(Math.abs(el.getBoundingClientRect().width - 560) < 0.5, "the dialog is " + el.getBoundingClientRect().width + " wide, not 560");
        check(d.Title === TITLE && words(el, ".pr-dlg-title") === TITLE, "the dialog is not titled " + TITLE);
        check(words(el, ".pr-dlg-subtitle") === INTRO, "the line under the title is not PadForge's");
        var symbol = q(".rd-mic svg", el);
        check(shown(symbol) && Math.abs(symbol.getBoundingClientRect().width - 16) < 0.6, "the microphone's symbol is not 16 wide");
        check(q(".rd-status", el).getAttribute("aria-live") === "polite", "the live line is not read out politely");
        var two = boxes();
        check(two.length === 2 && two[0].placeholder === "Phrase to say" && two[0].getAttribute("aria-label") === "Phrase" && two[0].value === ""
            && two[1].placeholder === "Button name" && two[1].getAttribute("aria-label") === "Name" && two[1].value === "", "the two boxes are not PadForge's");
        check(Math.abs(two[0].getBoundingClientRect().width - two[1].getBoundingClientRect().width) < 1, "the two boxes do not share the row in halves");
        check(document.activeElement === two[0], "the phrase box does not have the focus");
        check(register().textContent === REGISTER && register().classList.contains("ember-primary"), "Register is not PadForge's primary button");
        check(!shown(q(".rd-block", el)) && d.PhrasesBlockVisible === false, "the list shows with no phrase registered");
        var toggle = q(".pr-dlg-more-toggle", el);
        check(words(toggle, ".pr-dlg-more-header") === MORE && words(toggle, ".pr-dlg-more-hint") === HINT, "More does not read PadForge's words");
        check(d.VoiceMoreIsExpanded === true && toggle.getAttribute("aria-expanded") === "true" && shown(settings()[0]), "More is not open while listening is off");
        check(settings().map(function (s) { return words(s, ".pr-dlg-label"); }).join("|") === LABELS.join("|"), "the settings under More are not PadForge's three");
        await settled({ on: false, mode: 0, sure: 0.8 }, "the settings at their usual values");
        var foot = qa(".pr-dlg-foot > button", el);
        check(foot.length === 1 && foot[0].textContent === CLOSE, "the foot is not Close alone");
        check(!q(".pr-dlg-close", el), "the dialog has an X, which PadForge's has not");
        out.records.push({ line: 10, file: DLG, check: "the dialog is 560 wide and titled Voice Macros, the box's Title, with PadForge's line under it and no X" });

        // -- A phrase from before the speech model was there --
        // The model loads at the first letter typed, so the phrase is taken,
        // and the dialog is closed before the model has a say.
        B.step("a phrase the speech model does not know");
        M.set(d, "PhraseBoxText", STRANGE);
        M.invoke(d, "RegisterButton_Click");
        M.invoke(d, "Cancel");
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "the dialog to close after its first phrase");
        // The phrase's row in the Test card moves the button down.
        await B.waitFor(function () { return list(vm.VoicePhrases).length === 2 && drawn(vm); }, 8000, "the phrase in the Test card");
        await B.sleep(300);
        el = await open(vm);
        await B.waitFor(function () { return rows().length === 1 && shown(q(".rd-row-under", rows()[0])) && words(rows()[0], ".rd-row-under") === UNKNOWN; },
            30000, "the sentence under a phrase that the speech model does not know");
        check(words(rows()[0], ".rd-row-name") === STRANGE, "the phrase does not stand over its sentence");
        await heardOnce("RemoveButton_Click", REMOVE, function () { return press(q("button", rows()[0]), REMOVE); });
        await lists(vm, [], "the list without that phrase");
        two = boxes();

        // -- Register --
        B.step("Register");
        await B.typeLive(two[0], SAID, "the phrase box", 25);
        await B.typeLive(two[1], NAMED, "the name box", 25);
        await B.waitFor(function () { return dlg().PhraseBoxText === SAID && dlg().NameBoxText === NAMED; }, 4000, "the box to hold what was typed");
        await heardOnce("RegisterButton_Click", REGISTER, function () { return press(register(), REGISTER); });
        await reads(DONE.replace("{0}", NAMED), "the line after Register");
        await B.waitFor(function () { return boxes()[0].value === "" && boxes()[1].value === "" && dlg().PhraseBoxText === "" && dlg().NameBoxText === ""; },
            4000, "the boxes to empty");
        await B.waitFor(function () { return document.activeElement === boxes()[0]; }, 2000, "the phrase box to take the focus after Register");
        await lists(vm, [[SAID, NAMED]], "the list after Register");
        check(words(dialogEl(), ".rd-block .pr-dlg-head3") === HEAD, "the list's heading is not PadForge's");
        out.records.push({ line: 77, file: DLG, check: "Register sends RegisterButton_Click: the line reads PadForge's words with the name, both boxes "
            + "are empty, and the phrase box has the focus" });
        out.records.push({ line: 88, file: DLG, check: "the registered phrase stands under Phrases with its button's name and Remove, read on a fresh "
            + "connection, and the block is gone while no phrase is registered" });

        // -- Listening --
        B.step("Enable Voice Macros");
        await press(q(".switch-check-box", settings()[0]), LABELS[0]);
        await settled({ on: true, mode: 0, sure: 0.8 }, "the settings with listening on");
        await reads(IDLE, "the line of a dialog that listens");
        var name = null, sure = null, floors = [];
        // Everything the phrase heard shows, in one look: the row and the
        // Test card stay lit for a moment only.
        await B.waitFor(function () {
            var d = dlg(), el = dialogEl(), parts = qa(".rd-status > span", el);
            if (!d || d.HeardPhrase !== SAID || d.HeardTextText !== "" || parts.length !== 3) return false;
            name = d.HeardAfter.slice(HEARD[1].indexOf("{1}"));
            sure = parseFloat(d.HeardConfidenceText);
            return d.HeardBefore === HEARD[0] && d.HeardAfter === HEARD[1].replace("{1}", name) && name !== ""
                && el.querySelector(".rd-status").textContent === HEARD[0] + SAID + d.HeardAfter
                && parts[1].classList.contains("rd-said") && getComputedStyle(parts[1]).fontWeight === "600"
                && d.HeardConfidenceBrush === "ColdBrush" && !q(".rd-sure", el).classList.contains("quiet")
                && words(el, ".rd-sure") === d.HeardConfidenceText && sure >= 0.8
                && list(d.PhraseListItems)[0].IsActive === true && rows()[0].classList.contains("lit")
                && phrase(vm, NAMED).IsActive === true && phrase(vm, ANY).IsActive === true && drawn(vm);
        }, args.sayMs || 45000, "the phrase to be heard").catch(function (e) {
            var d = dlg();
            throw new Error(e.message + ", with " + (d.HeardPhrase ? "a phrase on the line" : "none on the line") + ", the row "
                + (list(d.PhraseListItems)[0].IsActive ? "lit" : "dark") + " and the Test card "
                + (phrase(vm, NAMED).IsActive ? "lit" : "dark"));
        });
        floors.push(sure);
        var fr = await B.fresh();
        check(fr.get(dlg().$id, "HeardPhrase") === SAID, "a fresh connection does not read the phrase heard");
        await B.waitFor(function () { return list(dlg().PhraseListItems)[0].IsActive === false && !rows()[0].classList.contains("lit")
            && phrase(vm, NAMED).IsActive !== true && drawn(vm); }, 5000, "the rows to go dark again");
        out.records.push({ line: 122, file: DLG, check: "Enable Voice Macros turns listening on, read on a fresh connection, and the line then waits for speech" });
        out.records.push({ line: 52, file: DLG, check: "the live line reads PadForge's words for a dialog that does not listen and for one that waits, and "
            + "a phrase said is heard: PadForge's sentence with the phrase in SemiBold and the microphone's name, how sure the recognizer was in the "
            + "cold color, and its row lit for a moment" });
        out.records.push({ line: 2778, check: "Manage Voice Macros shows on a microphone's row while the row's ShowManageVoicePhrases and the view "
            + "model's ShowDeviceTools hold" + (other ? ", and not on another row" : "") + ". Its click sends ManageVoicePhrases_Click, the box holds the "
            + "dialog as the Devices view model's RegisterVoicePhraseDialog, and the page shows it. The microphone's Test card shows Any Phrase and "
            + "a row for each registered phrase, which light when the phrase is said. The microphone is Linux's loopback sound card with a recorded voice" });

        // A sentence it does not know.
        B.step("a sentence it does not know");
        var lit = 0;
        await B.waitFor(function () {
            var d = dlg();
            if (d.HeardPhrase !== SAID && list(d.PhraseListItems)[0].IsActive) lit++;
            return d.HeardPhrase && d.HeardPhrase !== SAID && d.HeardAfter === IGNORED[1].replace("{1}", name)
                && d.HeardConfidenceBrush === "TextFillColorTertiaryBrush" && q(".rd-sure", dialogEl()).classList.contains("quiet");
        }, args.sayMs || 45000, "the sentence it does not know");
        check(lit === 0, "a sentence it does not know lit the phrase's row");

        // -- The mode, the confidence and the resets --
        B.step("the settings");
        await B.comboPick(q("select", settings()[1]), function (o) { return o.textContent === "Push to Talk"; }, "the mode's picker");
        await settled({ on: true, mode: 1, sure: 0.8 }, "Push to Talk");
        await B.slide(q("input[type=range]", settings()[2]), 0.93, "the confidence's slider");
        await settled({ on: true, mode: 1, sure: 0.93 }, "the confidence at 0.93");
        var sent = await heardOnce("ResetSetting_Click", "the confidence's reset", function () { return press(resetOf(2), "the confidence's reset"); });
        check(sent.arg && sent.arg.tag === "Confidence", "the confidence's reset did not name its setting");
        await settled({ on: true, mode: 1, sure: 0.8 }, "the confidence after its reset");
        sent = await heardOnce("ResetSetting_Click", "the mode's reset", function () { return press(resetOf(1), "the mode's reset"); });
        check(sent.arg && sent.arg.tag === "Mode", "the mode's reset did not name its setting");
        await settled({ on: true, mode: 0, sure: 0.8 }, "the mode after its reset");
        out.records.push({ line: 134, file: DLG, check: "the mode's picker shows Always and Push to Talk, and a pick reaches the box, read on a fresh connection" });
        out.records.push({ line: 147, file: DLG, check: "the confidence's slider reaches the box, read on a fresh connection, and the value beside it is "
            + "the box's text for it" });
        out.records.push({ line: 140, file: DLG, check: "the mode's reset sends ResetSetting_Click with Mode, which puts it back to Always" });
        out.records.push({ line: 154, file: DLG, check: "the confidence's reset sends ResetSetting_Click with Confidence, which puts it back to 0.80" });

        // -- Enter --
        B.step("Enter");
        await B.typeLive(boxes()[0], OTHER.toUpperCase(), "the phrase box", 25);
        var took = null;
        await heardOnce("PhraseBox_KeyDown", "Enter", async function () { took = await B.press(boxes()[1], "Enter", "the name box"); });
        check(took, "Enter went past the name box");
        await reads(DONE.replace("{0}", OTHER), "the line after Enter");
        await lists(vm, [[SAID, NAMED], [OTHER, OTHER]], "the list after Enter");
        await B.waitFor(function () { return document.activeElement === boxes()[0]; }, 2000, "the phrase box to take the focus after Enter");
        out.records.push({ line: 69, file: DLG, check: "the phrase box sends its text as it is typed, and a phrase registers in small letters whatever "
            + "case it was typed in" });
        out.records.push({ line: 73, file: DLG, check: "the name box sends its text as it is typed, Enter in it sends PhraseBox_KeyDown, which registers "
            + "as Register does, and a phrase with no name takes its own words as its name" });

        // -- A phrase refused --
        B.step("a phrase refused");
        await B.typeLive(boxes()[0], STRANGE, "the phrase box", 25);
        register().focus();
        await heardOnce("RegisterButton_Click", REGISTER, function () { return press(register(), REGISTER); });
        await reads(UNKNOWN, "the line for a word that the speech model does not know");
        await B.waitFor(function () { return document.activeElement === boxes()[0]; }, 2000, "the phrase box to take the focus after the refusal");
        check(boxes()[0].value === STRANGE && dlg().PhraseBoxText === STRANGE, "the phrase box lost what was typed");
        await lists(vm, [[SAID, NAMED], [OTHER, OTHER]], "the list after the refusal");
        await B.typeThenLeave(boxes()[0], "", "the phrase box");
        await B.waitFor(function () { return dlg().PhraseBoxText === ""; }, 4000, "the box to hold an empty phrase");
        out.records.push({ line: 77, file: DLG, check: "a phrase with a word that the speech model does not know is refused with that word on the line, "
            + "and its box keeps it and gets the focus, and one registered before the model was loaded has the sentence under it when the dialog opens again" });

        // -- A phrase that is never heard --
        // The box names the word that the speech model does not know, for a
        // phrase that stood in the list before. The page is told so here.
        B.step("a phrase that is never heard");
        var silent = list(dlg().PhraseListItems)[1], tall = rows()[1].getBoundingClientRect().height;
        var SILENT = "The speech model does not know the word " + OPENQ + "bridge" + CLOSEQ + ", and this sentence is as long as two lines of the row.";
        function under(i) { return q(".rd-row-under", rows()[i]); }
        check(under(1) && !shown(under(1)) && !rows()[1].hasAttribute("aria-description"), "a phrase that can be heard has a sentence under it");
        M.receive({ op: "change", id: silent.$id, prop: "Unheard", value: SILENT });
        await B.waitFor(function () { return shown(under(1)) && under(1).textContent === SILENT; }, 2000, "the sentence under the phrase");
        check(rows()[1].getAttribute("aria-description") === SILENT, "the sentence is not read out with its row");
        check(words(rows()[1], ".rd-row-name") === OTHER && shown(q(".rd-row-name", rows()[1])), "the phrase is gone over its sentence");
        var line2 = under(1).getBoundingClientRect(), all2 = rows()[1].getBoundingClientRect(), note2 = q(".rd-row-note", rows()[1]).getBoundingClientRect();
        check(all2.height > tall + 10 && line2.bottom <= all2.bottom - 5 && line2.right <= note2.left, "the sentence does not fit into its row");
        check(!shown(under(0)), "the other phrase has the sentence too");
        M.receive({ op: "change", id: silent.$id, prop: "Unheard", value: null });
        await B.waitFor(function () {
            return !shown(under(1)) && !rows()[1].hasAttribute("aria-description") && Math.abs(rows()[1].getBoundingClientRect().height - tall) < 0.6;
        }, 2000, "the sentence to go");
        out.records.push({ line: 100, file: DLG, check: "a phrase that is never heard has the row's sentence under it, wrapped and read out with the row, "
            + "and the row has no such line while the box has none" });

        // -- More --
        B.step("More");
        await press(q(".pr-dlg-more-toggle", dialogEl()), MORE);
        await B.waitFor(function () { return dlg().VoiceMoreIsExpanded === false && !shown(settings()[0]); }, 4000, "More to close");
        check((await B.fresh()).get(dlg().$id, "VoiceMoreIsExpanded") === false, "a fresh connection reads More open");
        await press(q(".pr-dlg-more-toggle", dialogEl()), MORE);
        await B.waitFor(function () { return dlg().VoiceMoreIsExpanded === true && shown(settings()[0]); }, 4000, "More to open");
        out.records.push({ line: 112, file: DLG, check: "More holds the three settings with PadForge's hint, opens by itself while listening is off, and "
            + "its click closes and opens it on the page and on the box" });

        // -- Refused --
        B.step("refused");
        var eng = engine(), refused = false;
        if (eng && eng.EnableTwitchChat === false) {
            M.set(eng, "EnableTwitchChat", true);
            await B.sleep(1200);
            check(engine().EnableTwitchChat === false && (await B.fresh()).get(eng.$id, "EnableTwitchChat") === false,
                "the box took a set outside the open dialog");
            refused = true;
        } else {
            out.notes.push("no Twitch Chat switch at false to try a set with");
        }

        // -- Listening off by its reset, and Remove --
        B.step("Remove");
        sent = await heardOnce("ResetSetting_Click", "the switch's reset", function () { return press(resetOf(0), "the switch's reset"); });
        check(sent.arg && sent.arg.tag === "Enabled", "the switch's reset did not name its setting");
        await settled({ on: false, mode: 0, sure: 0.8 }, "the settings after the switch's reset");
        await reads(OFF, "the line after the switch's reset");
        out.records.push({ line: 126, file: DLG, check: "the switch's reset sends ResetSetting_Click with Enabled, which turns listening off, and the line "
            + "says so" });
        sent = await heardOnce("RemoveButton_Click", REMOVE, function () { return press(q("button", rows()[1]), REMOVE); });
        check(sent.arg && sent.arg.Phrase === OTHER, "Remove did not send the phrase's row");
        await lists(vm, [[SAID, NAMED]], "the list after Remove");
        check(document.activeElement === boxes()[0], "the phrase box does not have the focus after Remove");
        await heardOnce("RemoveButton_Click", REMOVE, function () { return press(q("button", rows()[0]), REMOVE); });
        await lists(vm, [], "the empty list");
        out.records.push({ line: 102, file: DLG, check: "Remove sends RemoveButton_Click with its row, which takes the phrase off the list, the box and the "
            + "microphone's Test card, read on a fresh connection, and gives the phrase box the focus" });

        // -- Close and Escape --
        B.step("close");
        await heardOnce("Cancel", CLOSE, function () { return press(qa(".pr-dlg-foot > button", dialogEl())[0], CLOSE); });
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "Close to close the dialog");
        check((await B.fresh()).get(vm.$id, "RegisterVoicePhraseDialog") == null, "a fresh connection still reads the dialog after Close");
        check(document.activeElement && document.activeElement.textContent === TOOL, "the focus did not go back to " + TOOL);
        el = await open(vm);
        check(await B.press(boxes()[0], "Escape", "the phrase box"), "Escape went past the dialog");
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "Escape to close the dialog");
        check((await B.fresh()).get(vm.$id, "RegisterVoicePhraseDialog") == null, "a fresh connection still reads the dialog after Escape");
        out.records.push({ line: 35, file: DLG, check: "Close stands alone in the foot and sends Cancel, which closes the dialog, read on a fresh "
            + "connection, and the focus goes back to Manage Voice Macros. Escape closes it too"
            + (refused ? ". While it is open the box refuses a set outside it, read on a fresh connection" : "") });
        out.notes.push("the phrase was heard with confidence " + floors.join(", "));
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            var open0 = dlg(), dv = devices();
            if (open0) {
                M.set(open0, "EnabledBoxIsChecked", false);
                M.set(open0, "ModeBoxSelectedIndex", 0);
                M.set(open0, "ConfidenceSliderValue", 0.8);
                list(open0.PhraseListItems).filter(function (t) { return t.Phrase === SAID || t.Phrase === OTHER; }).forEach(function (t) {
                    M.invoke(open0, "RemoveButton_Click", t);
                });
                await B.sleep(600);
                M.invoke(open0, "Cancel");
                await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close in the clean-up");
            }
            if (dv && picked0 && list(dv.Devices).indexOf(picked0) >= 0) M.invoke(dv, "SetPicked", [picked0]);
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
