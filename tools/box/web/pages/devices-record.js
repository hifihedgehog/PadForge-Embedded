// NFC Tags and Voice Macros, the two dialogs that register what a device's
// buttons are, each opened from the device tools of the Devices page
// (DevicesPage.xaml 2775-2780, pages/devices.js) at bb59658c8:
// - RegisterNfcTagDialog (Views/RegisterNfcTagDialog.xaml and .xaml.cs), for
//   a device that reads tags. The box holds it as the Devices view model's
//   RegisterNfcTagDialog (model/NfcTags.cs).
// - RegisterVoicePhraseDialog (Views/RegisterVoicePhraseDialog.xaml and
//   .xaml.cs), for a microphone and a Bluetooth pad with one. The box holds
//   it as the Devices view model's RegisterVoicePhraseDialog
//   (model/VoiceMacros.cs).
// The box runs each dialog's own lines and holds it until it closes. The page
// draws it from the members the box sends and sends each press as a call, and
// the box sends what each call, each tag and each phrase heard changed.
// BoxDialogWindow (pages/profiles.js) draws the window, 560 wide with no X
// (DialogWindow.cs 29-32). While one is open the box refuses every set and
// call outside it.
//
// Each list is the chat commands dialog's (pages/extras.js): the same
// DialogListBox with a Remove in each row.
(function (global) {
    "use strict";

    var S = global.BoxShell, Icons = global.BoxIcons, UI = global.BoxUI;
    var h = S.h;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key) that the dialogs' markup names and the box does not send.
    var W = BoxWords({
        Common_Remove: "Remove", // 66
        Common_More: "More", // 79
        Common_Close: "Close", // 4674
        Nfc_Subtitle: "Tap a tag on the reader and name it. It becomes a button you can map.", // 4676
        Nfc_NameLabel: "Name", // 4678
        Nfc_NamePlaceholder: "Name this tag", // 4679
        Nfc_RegisterButton: "Register", // 4680
        Nfc_RegisteredTagsHeader: "Registered", // 4681
        Voice_Subtitle: "Say a phrase and it presses a button you can map. Every microphone PadForge can reach listens.", // 5549
        Voice_EnableLabel: "Enable Voice Macros", // 5551
        Voice_EnableTooltip: "Turns listening on. While enabled, each registered phrase is a button that fires when you say it. The recognition model ships inside PadForge and works entirely offline.", // 5552
        Voice_ModeLabel: "Listening", // 5553
        Voice_ModeTooltip: "Always keeps the microphone open. Push to Talk listens only while a bound Voice Listen macro is held.", // 5554
        Voice_MoreHint: "Listening on or off, mode, confidence", // 5555
        Voice_ModeAlways: "Always", // 5556
        Voice_ModePushToTalk: "Push to Talk", // 5557
        Voice_ConfidenceLabel: "Minimum Confidence", // 5558
        Voice_ConfidenceTooltip: "How sure the recognizer must be before a phrase fires. Raise it if random speech triggers macros, lower it if your phrases are missed.", // 5559
        Voice_PhraseLabel: "Phrase", // 5564
        Voice_PhrasePlaceholder: "Phrase to say", // 5565
        Voice_NameLabel: "Name", // 5566
        Voice_NamePlaceholder: "Button name", // 5567
        Voice_RegisterButton: "Register", // 5568
        Voice_RegisteredHeader: "Phrases" // 5569
    });

    var nfcShown = null, voiceShown = null;

    function model() { return global.padforge && global.padforge.model; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function items(v) { return Array.isArray(v) ? v.filter(known) : []; }

    function button(cls, words, act) {
        var b = h("button", "ui-button " + cls, words);
        b.type = "button";
        b.addEventListener("click", act);
        return b;
    }

    // A dialog's text box, DialogTextBox, bound to PROP: its text goes to the
    // box as it is typed, so the box's lines read what was typed. An answer to
    // a text still waiting leaves the box alone, and a text nobody here typed
    // replaces it. The page reads PROP again 400 ms after each text and each
    // press, as a binding reads its source back (pages/pad-kit.js, settle),
    // since a press that comes in the flush of the last key brings no change
    // back. Enter in it presses ENTER.
    function textBox(v, prop, o) {
        var d = v.obj, sent = [], round = 0;
        var box = global.BoxPadKit.keyboardRing(v.src, h("input", "text-box pr-dlg-name rd-text"));
        box.type = "text";
        box.spellcheck = false;
        box.autocomplete = "off";
        box.placeholder = o.placeholder;
        box.setAttribute("aria-label", o.label);
        box.setAttribute("data-fills", "");
        box.value = str(d[prop]);
        function show(now) {
            if (box.value !== str(now)) box.value = str(now);
        }
        box.readBack = function (then) {
            var mine = ++round;
            v.src.settle(d, prop, function (now) {
                if (mine !== round) return;
                sent.length = 0;
                show(now);
                if (then) then(now);
            }, sent);
        };
        box.addEventListener("input", function () {
            sent.push(box.value);
            v.src.set(d, prop, box.value);
            box.readBack();
        });
        box.addEventListener("keydown", function (e) {
            if (e.key !== "Enter" || e.isComposing) return;
            e.preventDefault();
            o.enter();
        });
        v.src.watch(d, prop, function (now) {
            var i = sent.indexOf(str(now));
            if (i >= 0) sent.splice(0, i + 1);
            else show(now);
        });
        return box;
    }

    // DialogListBox in DialogList: a row for each item (DialogListItem), read
    // by its first text, which takes the room and is cut short with an
    // ellipsis, its second 12 at either side in the note's text, and Remove,
    // DialogSmallQuietButton. The rows go and come whole, as the box's list
    // does. The list is one stop for Tab (TabNavigation Once, wpf ListBox.cs
    // 62): the row that had the focus last, the first at the start, and Tab
    // goes from the row to its Remove and then past the list (Local,
    // ListBoxItem.cs 46). A press on a row away from its Remove gives it the
    // focus (ListBoxItem.cs 241-274), and the arrow keys move the focus from
    // row to row (ListBox.cs 342-389). Home, End, Page Up, Page Down and the
    // text search on o.words are the shared list's (controls/controls.js,
    // listKeys). The theme's focus visual shows on a row the keyboard brought
    // the focus to. o.lit names the item's member that lights its row while
    // true. o.under names the member whose sentence stands under the row's name
    // while it has one, which is read out with the row too.
    function rowList(v, o) {
        var frame = h("div", "pr-cf-list");
        var scroll = h("div", "rd-scroll");
        scroll.setAttribute("role", "list");
        scroll.setAttribute("aria-label", o.label);
        scroll.setAttribute("data-ui", "ScrollViewer");
        frame.appendChild(scroll);
        // rowsSrc holds what the rows drawn now watch.
        var rows = [], stop = null, rowsSrc = null;
        function closeRows() {
            if (rowsSrc) rowsSrc.close();
            rowsSrc = null;
        }
        v.src.offs.push(closeRows);
        function stops() {
            if (rows.indexOf(stop) < 0) stop = rows[0] || null;
            rows.forEach(function (r) { r.node.tabIndex = r.remove.tabIndex = r === stop ? 0 : -1; });
        }
        function row(item) {
            var node = h("div", "rd-row");
            node.setAttribute("role", "listitem");
            node.setAttribute("aria-label", o.name(item));
            var name = h("span", "rd-row-name", o.name(item));
            if (o.under) {
                var both = h("div", "rd-row-both"), under = h("span", "rd-row-under");
                both.appendChild(name);
                both.appendChild(under);
                node.appendChild(both);
                var tell = function (sentence) {
                    under.textContent = str(sentence);
                    under.hidden = under.textContent === "";
                    if (under.hidden) node.removeAttribute("aria-description");
                    else node.setAttribute("aria-description", under.textContent);
                };
                tell(item[o.under]);
                rowsSrc.watch(item, o.under, tell);
            } else {
                node.appendChild(name);
            }
            node.appendChild(h("span", "rd-row-note", o.note(item)));
            var remove = button("rd-quiet", W.Common_Remove, function () { o.remove(item); });
            node.appendChild(remove);
            if (o.lit) {
                node.classList.toggle("lit", item[o.lit] === true);
                rowsSrc.watch(item, o.lit, function (on) { node.classList.toggle("lit", on === true); });
            }
            node.addEventListener("focus", function () { node.classList.toggle("kb", v.src.keyboardLast()); });
            node.addEventListener("blur", function () { node.classList.remove("kb"); });
            scroll.appendChild(node);
            return { node: node, item: item, remove: remove };
        }
        function of(t) { return rows.filter(function (r) { return r.node.contains(t); })[0] || null; }
        frame.show = function (list) {
            var was = stop ? o.key(stop.item) : null;
            scroll.textContent = "";
            closeRows();
            rowsSrc = new global.BoxPadKit.Source();
            rows = list.map(row);
            stop = rows.filter(function (r) { return o.key(r.item) === was; })[0] || null;
            stops();
        };
        v.src.listen(scroll, "mousedown", function (e) {
            var r = e.button === 0 || e.button === 2 ? of(e.target) : null;
            if (!r || e.target.closest("button")) return;
            e.preventDefault();
            r.node.focus({ preventScroll: true });
        });
        v.src.listen(scroll, "focusin", function (e) {
            var r = of(e.target);
            if (!r) return;
            stop = r;
            stops();
            if (e.target === r.node) r.node.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        UI.listKeys(scroll, {
            rows: function () { return rows.map(function (r) { return r.node; }); },
            words: function (i) { return o.words(rows[i].item); },
            go: function (i) { rows[i].node.focus({ preventScroll: true }); }
        });
        v.src.listen(scroll, "keydown", function (e) {
            if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
            var i = rows.indexOf(of(e.target)), last = rows.length - 1;
            if (i < 0) return;
            var to = e.key === "ArrowDown" ? Math.min(i + 1, last) : e.key === "ArrowUp" ? Math.max(i - 1, 0) : -1;
            if (to < 0) return;
            e.preventDefault();
            rows[to].node.focus({ preventScroll: true });
        });
        v.src.listen(scroll, "contextmenu", function (e) { e.preventDefault(); });
        return frame;
    }

    // The heading over a list, DialogHead3, and the list, gone together while
    // the list is empty.
    function listBlock(words, list) {
        var block = h("div", "rd-block");
        var head = h("div", "pr-dlg-head3", words);
        head.setAttribute("role", "heading");
        head.setAttribute("aria-level", "2");
        block.appendChild(head);
        block.appendChild(list);
        return block;
    }

    function openNfc(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = nfcShown = Win.view(d, before);
        function call(name, arg) {
            if (nfcShown === v) v.src.invoke(d, name, arg);
        }
        // Close is IsCancel with no handler, so it and Escape send Cancel
        // (27-28). There is no default button, so Enter outside the Name box
        // does nothing.
        v.cancel = function () { call("Cancel"); };
        v.enter = null;
        v.src.keyboardLast();
        Win.frame(v, str(d.Title), { id: "nfc-dlg", cls: "rd-dialog" });
        Win.subtitle(v, W.Nfc_Subtitle);

        // The live line (36-50): DialogLiveBox, the flame 13 by 16, which is
        // the wait color until a tag is read and ember while it waits for its
        // name, 10 on either side of what the dialog waits for, read out
        // politely, and the tag's number at the line's end.
        var live = h("div", "rd-live");
        var flame = h("span", "rd-flame");
        var status = h("div", "rd-status");
        status.setAttribute("aria-live", "polite");
        var uid = h("span", "rd-figure");
        live.appendChild(flame);
        live.appendChild(status);
        live.appendChild(uid);
        v.body.appendChild(live);
        function liveShown() {
            flame.textContent = "";
            flame.appendChild(Icons.flame(16, str(d.FlameBrush) === "EmberBrush" ? "lit" : "cooling"));
            if (status.textContent !== str(d.StatusTextText)) status.textContent = str(d.StatusTextText);
            uid.textContent = str(d.UidTextText);
        }
        liveShown();
        v.src.watch(d, ["StatusTextText", "FlameBrush", "UidTextText"], liveShown);

        // The name row (52-62), 8 under it: a SettingRow 44 tall at the least
        // with the label, the Name box taking the rest, and Register,
        // DialogPrimaryButton, 10 after it, on while a tag waits for its name.
        var line = Kit.settingRow({ minHeight: 44 });
        line.classList.add("rd-name-row");
        var name = textBox(v, "NameBoxText", {
            label: W.Nfc_NameLabel,
            placeholder: W.Nfc_NamePlaceholder,
            enter: function () {
                call("NameBox_KeyDown");
                name.readBack();
            }
        });
        var register = button("ember-primary rd-register", W.Nfc_RegisterButton, function () {
            call("RegisterButton_Click");
            name.readBack();
        });
        line.add(h("div", "pr-dlg-label rd-label", W.Nfc_NameLabel), name, register);
        v.body.appendChild(line);
        function registerShown() { register.disabled = d.RegisterBtnIsEnabled !== true; }
        registerShown();
        v.src.watch(d, "RegisterBtnIsEnabled", registerShown);
        // A tag read while the Name box is empty gives the box the focus
        // (RegisterNfcTagDialog.xaml.cs 89).
        v.src.watch(d, "UidTextText", function (now) {
            if (str(now) !== "" && name.value.trim() === "") name.focus({ preventScroll: true });
        });

        // The registered tags (64-94), at most 240 tall, each with its name
        // and number. Remove takes the tag off at once and gives the Name box
        // the focus (113-115).
        var tags = rowList(v, {
            label: W.Nfc_RegisteredTagsHeader,
            key: function (t) { return str(t.Uid); },
            name: function (t) { return str(t.Name); },
            note: function (t) { return str(t.Uid); },
            // TagEntry has no words of its own (NfcTagRegistry.cs 24-32), so
            // the search reads the name of its type on every row.
            words: function () { return "PadForge.Common.Input.NfcTagRegistry+TagEntry"; },
            remove: function (t) {
                call("RemoveButton_Click", t);
                name.focus({ preventScroll: true });
            }
        });
        var block = listBlock(W.Nfc_RegisteredTagsHeader, tags);
        v.body.appendChild(block);
        function tagsShown() {
            block.hidden = d.TagsBlockVisible !== true;
            tags.show(items(d.TagListItems));
        }
        tagsShown();
        v.src.watch(d, ["TagsBlockVisible", "TagListItems"], tagsShown);

        v.foot.appendChild(button("pr-dlg-button", W.Common_Close, function () { v.cancel(); }));
        Win.mount(v);
        Win.run(v);
        // Loaded gives the Name box the focus (56).
        name.focus({ preventScroll: true });
    }

    function closeNfc(restore) {
        var v = nfcShown;
        if (!v) return;
        nfcShown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // Voice Macros. The rows under More follow PadForge's SettingRows, whose
    // parts the section kit (pages/pad-kit.js) draws.
    function openVoice(d, before) {
        var Kit = global.BoxPadKit, Win = global.BoxDialogWindow;
        var v = voiceShown = Win.view(d, before);
        function call(name, arg) {
            if (voiceShown === v) v.src.invoke(d, name, arg);
        }
        // Close is IsCancel with no handler, so it and Escape send Cancel
        // (35-36). There is no default button: Enter registers from the two
        // boxes alone.
        v.cancel = function () { call("Cancel"); };
        v.enter = null;
        v.src.keyboardLast();
        Win.frame(v, str(d.Title), { id: "voice-dlg", cls: "rd-dialog rd-voice" });
        Win.subtitle(v, W.Voice_Subtitle);

        // The live line (43-58): DialogLiveBox, the microphone at 16 in the
        // cold color, 10 on either side of what was last heard, read out
        // politely, and how sure the recognizer was at the line's end. The
        // line is a plain sentence, or a sentence with the phrase set apart
        // in SemiBold (ShowHeard, RegisterVoicePhraseDialog.xaml.cs 126-140).
        var live = h("div", "rd-live");
        var mic = h("span", "rd-mic");
        mic.appendChild(UI.kindIcon("E720", null, 16));
        var heard = h("div", "rd-status");
        heard.setAttribute("aria-live", "polite");
        heard.setAttribute("aria-atomic", "true");
        var sure = h("span", "rd-sure");
        live.appendChild(mic);
        live.appendChild(heard);
        live.appendChild(sure);
        v.body.appendChild(live);
        function liveShown() {
            heard.textContent = str(d.HeardTextText);
            if (heard.textContent === "") {
                heard.appendChild(h("span", null, str(d.HeardBefore)));
                heard.appendChild(h("span", "rd-said", str(d.HeardPhrase)));
                heard.appendChild(h("span", null, str(d.HeardAfter)));
            }
        }
        function sureShown() {
            sure.textContent = str(d.HeardConfidenceText);
            sure.classList.toggle("quiet", str(d.HeardConfidenceBrush) !== "ColdBrush");
        }
        liveShown();
        sureShown();
        v.src.watch(d, ["HeardTextText", "HeardBefore", "HeardPhrase", "HeardAfter"], function () { v.src.frame(liveShown); });
        v.src.watch(d, ["HeardConfidenceText", "HeardConfidenceBrush"], sureShown);

        // The phrase to say and its button's name (62-80), 8 under the line
        // and 44 tall at the least: the two boxes in equal shares, 10 apart,
        // and Register, DialogPrimaryButton, 10 after them. Enter in either
        // box registers. A phrase that registers clears both boxes and gives
        // the phrase box the focus (RegisterVoicePhraseDialog.xaml.cs
        // 199-204). One that is refused stays in its box, which gets the
        // focus too, as RegisterButton_Click gives it, unless the user has
        // gone elsewhere since the press.
        var pressed = false, from = null;
        function focusPhrase() {
            pressed = false;
            phrase.focus({ preventScroll: true });
        }
        function registered(now) {
            if (pressed && str(now) === "") focusPhrase();
        }
        function answered() {
            var at = document.activeElement;
            if (pressed && (at === from || !at || at === document.body)) focusPhrase();
            pressed = false;
        }
        function press(name) {
            from = document.activeElement;
            pressed = phrase.value.trim() !== "";
            call(name);
            named.readBack();
            phrase.readBack(answered);
        }
        var line = h("div", "rd-phrase-row");
        var phrase = textBox(v, "PhraseBoxText", {
            label: W.Voice_PhraseLabel,
            placeholder: W.Voice_PhrasePlaceholder,
            enter: function () { press("PhraseBox_KeyDown"); }
        });
        var named = textBox(v, "NameBoxText", {
            label: W.Voice_NameLabel,
            placeholder: W.Voice_NamePlaceholder,
            enter: function () { press("PhraseBox_KeyDown"); }
        });
        line.appendChild(phrase);
        line.appendChild(named);
        line.appendChild(button("ember-primary rd-register", W.Voice_RegisterButton, function () { press("RegisterButton_Click"); }));
        v.body.appendChild(line);
        v.src.watch(d, "PhraseBoxText", registered);

        // The registered phrases (84-110), at most 240 tall, each with its
        // button's name, lit in the picked fill for a moment when its phrase
        // is heard and fires (23-30). Remove takes the phrase off at once and
        // gives the phrase box the focus (208-218).
        var phrases = rowList(v, {
            label: W.Voice_RegisteredHeader,
            key: function (p) { return str(p.Phrase); },
            name: function (p) { return str(p.Phrase); },
            note: function (p) { return str(p.Name); },
            // The phrase, the row's ToString (RegisterVoicePhraseDialog.xaml.cs
            // 52).
            words: function (p) { return str(p.Phrase); },
            lit: "IsActive",
            // The sentence that names a word the speech model does not know,
            // so the phrase is never heard (RegisterVoicePhraseDialog.xaml
            // 100-115).
            under: "Unheard",
            remove: function (p) {
                call("RemoveButton_Click", p);
                phrase.focus({ preventScroll: true });
            }
        });
        var block = listBlock(W.Voice_RegisteredHeader, phrases);
        v.body.appendChild(block);
        function phrasesShown() {
            block.hidden = d.PhrasesBlockVisible !== true;
            phrases.show(items(d.PhraseListItems));
        }
        phrasesShown();
        v.src.watch(d, ["PhrasesBlockVisible", "PhraseListItems"], phrasesShown);

        // More (112-157): DialogMoreRow, open where the box has it open. The
        // dialog opens it by itself while a setting under it is off its usual
        // value (RegisterVoicePhraseDialog.xaml.cs 75-77), and the page tells
        // the box when it opens or closes.
        var more = Win.moreRow(v.body, {
            id: "voice-dlg-more-site", header: W.Common_More, hint: W.Voice_MoreHint, expanded: d.VoiceMoreIsExpanded === true
        });
        function expanded(now) { more.expand(now === true); }
        more.toggle.addEventListener("click", function () {
            v.src.set(d, "VoiceMoreIsExpanded", more.node.classList.contains("expanded"));
            v.src.settle(d, "VoiceMoreIsExpanded", expanded);
        });
        v.src.watch(d, "VoiceMoreIsExpanded", expanded);
        // A setting's row: its label, tipped as its control is, the control's
        // parts, and its reset, SettingResetButton, which runs
        // ResetSetting_Click with the reset's Tag.
        function row(words, tip, tag, parts) {
            var r = Kit.settingRow({ minHeight: 44 });
            var label = h("div", "pr-dlg-label", words);
            label.title = tip;
            r.add(label);
            r.add.apply(r, parts);
            r.add(Kit.settingReset(v.src, d, "ResetSetting_Click", words, { tag: tag }));
            more.site.appendChild(r);
        }
        row(W.Voice_EnableLabel, W.Voice_EnableTooltip, "Enabled",
            [Kit.switchCheck(v.src, d, "EnabledBoxIsChecked", W.Voice_EnableLabel, W.Voice_EnableTooltip)]);
        var mode = Kit.comboBox(v.src, d, "ModeBoxSelectedIndex", [{ text: W.Voice_ModeAlways }, { text: W.Voice_ModePushToTalk }],
            { byIndex: true, minWidth: 170, label: W.Voice_ModeLabel });
        mode.setAttribute("data-tip", W.Voice_ModeTooltip);
        row(W.Voice_ModeLabel, W.Voice_ModeTooltip, "Mode", [mode]);
        // The confidence (143-155): EmberSlider at most 280 wide, and the
        // value the box writes for it, 10 after it at 13.
        var slider = Kit.uiSlider(v.src, d, "ConfidenceSliderValue", {
            min: 0.5, max: 0.99, small: 0.01, large: 0.05, label: W.Voice_ConfidenceLabel, tip: W.Voice_ConfidenceTooltip
        });
        slider.style.setProperty("--MaxWidth", "280px");
        var floor = h("span", "rd-floor");
        function floorShown() { floor.textContent = str(d.ConfidenceTextText); }
        floorShown();
        v.src.watch(d, "ConfidenceTextText", floorShown);
        row(W.Voice_ConfidenceLabel, W.Voice_ConfidenceTooltip, "Confidence", [slider, floor]);

        v.foot.appendChild(button("pr-dlg-button", W.Common_Close, function () { v.cancel(); }));
        Win.mount(v);
        Win.run(v);
        // Loaded gives the phrase box the focus (86).
        phrase.focus({ preventScroll: true });
    }

    function closeVoice(restore) {
        var v = voiceShown;
        if (!v) return;
        voiceShown = null;
        global.BoxDialogWindow.unmount(v, restore);
    }

    // -- Following the box --

    // The dialogs the Devices view model holds (root.Devices), from each
    // graph on, as pages/devices-keylights.js follows Map Key Lights.
    var followed = [
        { prop: "RegisterNfcTagDialog", shown: function () { return nfcShown; }, open: openNfc, close: closeNfc },
        { prop: "RegisterVoicePhraseDialog", shown: function () { return voiceShown; }, open: openVoice, close: closeVoice }
    ];

    function follow() {
        var M = model();
        if (!M || !M.onGraph) return;
        var rootSrc = null, holdSrc = null;
        M.onGraph(function (root) {
            if (rootSrc) rootSrc.close();
            if (holdSrc) holdSrc.close();
            holdSrc = null;
            followed.forEach(function (f) { f.close(false); });
            var Kit = global.BoxPadKit;
            if (!Kit || !global.BoxDialogWindow) return;
            rootSrc = new Kit.Source();
            var devices = null;
            function sync(f) {
                var d = devices ? known(devices[f.prop]) : null, v = f.shown();
                if (v ? v.obj === d : !d) return;
                var before = v ? v.before : document.activeElement;
                f.close(!d);
                if (d) f.open(d, before);
            }
            function follows() {
                if (holdSrc) holdSrc.close();
                holdSrc = new Kit.Source();
                devices = known(root.Devices);
                if (devices) followed.forEach(function (f) { holdSrc.watch(devices, f.prop, function () { sync(f); }); });
                followed.forEach(sync);
            }
            rootSrc.watch(root, "Devices", follows);
            follows();
        });
    }

    follow();
})(window);
