// The four dialogs Automation opens (at bb59658c8): Pick Devices
// (Views/PickDevicesDialog.xaml), Add a Network Assistant and the key it
// makes (Views/NetworkAssistantDialog.xaml), Port
// (Views/NetworkPortDialog.xaml) and Pair a Device
// (Views/AnswerPairDialog.xaml). The box holds each on Live.Engine under the
// window's name while it is open, with what its lines set its parts to, and
// null while it is not. A press goes back as the call that has its handler's
// name. BoxDialogWindow (pages/profiles.js) draws the window. A question
// before a switch turns on is Main.Settings.ConfirmDialog's, which
// pages/profiles.js draws.
(function () {
    "use strict";

    var S = window.BoxShell;
    var Kit, Win;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = BoxWords({
        Common_Cancel: "Cancel", // 63
        Common_OK: "OK", // 67
        Common_Copy: "Copy", // 71
        Net_Port_Label: "Port", // 7148
        Net_Add_Name: "Name", // 7167
        Net_Add_Level: "Level", // 7168
        Net_Add_Make: "Make Key", // 7169
        Net_Key_Label: "Key", // 7174
        Net_Key_For: "For", // 7175
        Net_Key_ForHint: "Or Any Other Host, for the address and the header to paste in its settings.", // 7177
        Net_Key_Line_Label: "What to Paste", // 7178
        Net_Key_Done: "Done", // 7182
        Net_Port_Title: "Change the Port", // 7183
        Net_Port_Subtitle: "Pick a port from 1024 to 49151. Each assistant\u2019s saved address names the port, so add each one again after the change.", // 7184
        Reach_Pick_Title: "Pick Devices", // 7195
        Reach_Pick_None: "No devices are on the Devices page.", // 7197
        Answer_Pair_Title: "Pair a Device", // 7224
        Answer_Pair_Qr: "Code to scan with the device\u2019s camera" // 7225
    });

    function known(o) { return o && typeof o === "object" ? o : null; }
    function str(x) { return typeof x === "string" ? x : ""; }

    // The dialogs drawn now, by the Dashboard's property that holds each.
    var shown = {};

    // A call on a dialog, while it is the one drawn.
    function call(v, name, arg) {
        if (shown[v.prop] === v) v.src.invoke(v.obj, name, arg);
    }

    // A button of a dialog's foot (DialogFootPanel, Dialogs.xaml 27-49).
    function footButton(v, words, primary, press) {
        var b = S.h("button", "ui-button" + (primary ? " ember-primary" : "") + " pr-dlg-button", words);
        b.type = "button";
        b.addEventListener("click", press);
        v.foot.appendChild(b);
        return b;
    }

    // Copy beside a box that is only read (NetworkAssistantDialog.xaml 59-61
    // and 85-87): a DialogButton 10 after it.
    function copyButton(v, handler) {
        var b = S.h("button", "ui-button pr-dlg-button ad-copy", W.Common_Copy);
        b.type = "button";
        b.addEventListener("click", function () { call(v, handler); });
        return b;
    }

    // A row's name over the dialogs' own width (DialogLabel, Dialogs.xaml
    // 124-130).
    function label(words) { return S.h("div", "pr-dlg-label", words); }

    // A line the dialog says, read out as it changes (LiveText.Polite) and
    // gone while the dialog hides it. visible is the property that says so,
    // or null for a line that always stands.
    function saidLine(v, cls, text, visible) {
        var line = S.h("div", cls);
        line.setAttribute("aria-live", "polite");
        function draw() {
            line.textContent = str(v.obj[text]);
            line.hidden = !!visible && v.obj[visible] !== true;
        }
        draw();
        v.src.watch(v.obj, visible ? [text, visible] : [text], draw);
        return line;
    }

    // A TextBox of the dialog's own: the text typed is the page's until a
    // press sends it.
    function typedBox(v, words, most) {
        var box = Kit.keyboardRing(v.src, S.h("input", "text-box ad-box"));
        box.type = "text";
        box.maxLength = most;
        box.autocomplete = "off";
        box.spellcheck = false;
        box.setAttribute("aria-label", words);
        return box;
    }

    // A list of the dialog's own, its lines as the box names them.
    function choices(items, at, words) {
        var select = S.h("select", "ad-list");
        select.setAttribute("data-ui", "ComboBox");
        select.setAttribute("aria-label", words);
        Kit.list(items).forEach(function (name, i) {
            var o = S.h("option", null, str(name));
            o.value = String(i);
            select.appendChild(o);
        });
        select.selectedIndex = typeof at === "number" ? at : -1;
        return select;
    }

    // -- Pick Devices --
    // PickDevicesDialog.xaml: the devices a program held to its own devices
    // may also drive and change, a check for each. The ticks are the page's
    // until OK sends the rows ticked.
    function openPick(v) {
        var d = v.obj;
        v.cancel = function () { call(v, "Cancel"); };
        v.enter = function () {
            var picked = [];
            boxes.forEach(function (b, i) { if (b.checked) picked.push(i); });
            call(v, "Ok_Click", { picked: picked });
        };
        Win.frame(v, W.Reach_Pick_Title, { id: "ad-pick", cls: "ad-pick" });
        Win.subtitle(v, str(d.SubtitleText));
        var none = S.h("div", "ad-note", W.Reach_Pick_None);
        none.hidden = d.NoneTextVisible !== true;
        v.body.appendChild(none);
        // The checks, 4 over and under each (29-36).
        var boxes = Kit.list(d.DeviceListItems).map(function (row) {
            var line = S.h("div", "ad-pick-row"), lab = S.h("label", "ui-check"), box = S.h("input");
            lab.setAttribute("data-ui", "CheckBox");
            box.type = "checkbox";
            box.checked = !!row && row.Picked === true;
            lab.appendChild(box);
            lab.appendChild(S.h("span", "ui-check-text", row ? str(row.Name) : ""));
            line.appendChild(lab);
            v.body.appendChild(line);
            return box;
        });
        footButton(v, W.Common_Cancel, false, function () { v.cancel(); });
        var ok = footButton(v, W.Common_OK, true, function () { v.enter(); });
        Win.mount(v);
        Win.run(v);
        // The first check takes the focus (InitialFocus.First, 25).
        (boxes[0] || ok).focus({ preventScroll: true });
    }

    // -- Port --
    // NetworkPortDialog.xaml. OK sends the text typed. The box takes a port
    // from 1024 to 49151 and closes, or says what it takes under the box and
    // the box here takes the focus again (.xaml.cs 32-43).
    function openPort(v) {
        var d = v.obj;
        v.cancel = function () { call(v, "Cancel"); };
        v.enter = function () {
            call(v, "Ok_Click", { port: box.value });
            box.focus({ preventScroll: true });
        };
        Win.frame(v, W.Net_Port_Title, { id: "ad-port", cls: "ad-port" });
        Win.subtitle(v, W.Net_Port_Subtitle);
        var row = Kit.settingRow({ minHeight: 44 });
        var box = typedBox(v, W.Net_Port_Label, 5);
        box.classList.add("ad-port-box");
        box.inputMode = "numeric";
        box.value = str(d.PortBoxText);
        row.add(label(W.Net_Port_Label), box);
        v.body.appendChild(row);
        v.body.appendChild(saidLine(v, "ad-error", "ErrorTextText", "ErrorTextVisible"));
        footButton(v, W.Common_Cancel, false, function () { v.cancel(); });
        footButton(v, W.Common_OK, true, function () { v.enter(); });
        Win.mount(v);
        Win.run(v);
        // The box with its text selected (16-20).
        box.focus({ preventScroll: true });
        box.select();
    }

    // -- Add a Network Assistant --
    // NetworkAssistantDialog.xaml, in one of its two views. The first asks
    // for a name and a level. The second shows the key once, with what to
    // paste for the assistant picked. The key is the dialog's own while it
    // is open, and nothing of it stays on the page once it closes
    // (.xaml.cs 160-167).
    function openAssistant(v) {
        var d = v.obj, keyed = d.KeyPanelVisible === true;
        v.cancel = function () { call(v, keyed ? "Done_Click" : "Cancel"); };
        Win.frame(v, str(d.TitleText), { id: "ad-net", cls: "ad-net" });
        Win.subtitle(v, str(d.SubtitleText));
        (keyed ? keyView : askView)(v, d);
    }

    // The name and the level (31-47), with Cancel and Make Key.
    function askView(v, d) {
        v.enter = function () {
            call(v, "Make_Click", { name: name.value, level: level.selectedIndex });
            // With no name the box says so and the name takes the focus
            // (.xaml.cs 119-124).
            if (!name.value.trim()) name.focus({ preventScroll: true });
        };
        var nameRow = Kit.settingRow({ minHeight: 44 });
        var name = typedBox(v, W.Net_Add_Name, 40);
        name.setAttribute("data-fills", "");
        nameRow.add(label(W.Net_Add_Name), name);
        v.body.appendChild(nameRow);
        var levelRow = Kit.settingRow({ minHeight: 44 });
        var level = choices(d.LevelBoxItems, d.LevelBoxSelectedIndex, W.Net_Add_Level);
        // The list fills its row up to 260, whatever its words' length
        // (41, and wpfui's ComboBox.xaml 164 stretches).
        level.style.width = "260px";
        levelRow.add(label(W.Net_Add_Level), Kit.fillsSlot(level, 260));
        v.body.appendChild(levelRow);
        v.body.appendChild(saidLine(v, "ad-error", "ErrorTextText", "ErrorTextVisible"));
        footButton(v, W.Common_Cancel, false, function () { v.cancel(); });
        footButton(v, W.Net_Add_Make, true, function () { v.enter(); });
        Win.mount(v);
        Win.run(v);
        name.focus({ preventScroll: true });
    }

    // The key and what to paste (49-91), with Done.
    function keyView(v, d) {
        v.enter = function () { call(v, "Done_Click"); };
        var keyRow = S.h("div", "ad-line");
        var key = typedBox(v, W.Net_Key_Label, 524288);
        key.readOnly = true;
        keyRow.appendChild(key);
        keyRow.appendChild(copyButton(v, "CopyKey_Click"));
        v.body.appendChild(keyRow);

        var hostRow = S.h("div", "ad-line ad-under");
        hostRow.appendChild(S.h("span", "ad-for", W.Net_Key_For));
        var host = choices(d.HostBoxItems, d.HostBoxSelectedIndex, W.Net_Key_For);
        host.classList.add("ad-host");
        host.addEventListener("change", function () { call(v, "Host_Changed", { index: host.selectedIndex }); });
        hostRow.appendChild(host);
        hostRow.appendChild(S.h("span", "ad-note ad-for-hint", W.Net_Key_ForHint));
        v.body.appendChild(hostRow);

        // The line wraps in its box, which is as tall as its text (82-84).
        var lineRow = S.h("div", "ad-line ad-under");
        var line = Kit.keyboardRing(v.src, S.h("textarea", "text-box ad-box ad-paste"));
        line.readOnly = true;
        line.rows = 1;
        line.spellcheck = false;
        line.setAttribute("aria-label", W.Net_Key_Line_Label);
        lineRow.appendChild(line);
        lineRow.appendChild(copyButton(v, "CopyLine_Click"));
        v.body.appendChild(lineRow);
        v.body.appendChild(saidLine(v, "ad-note ad-hint", "LineHintText", null));
        footButton(v, W.Net_Key_Done, true, function () { v.enter(); });

        function size() {
            line.style.height = "auto";
            line.style.height = line.scrollHeight + line.offsetHeight - line.clientHeight + "px";
        }
        function texts() {
            key.value = str(d.KeyBoxText);
            line.value = str(d.LineBoxText);
            if (line.isConnected) size();
        }
        texts();
        v.src.watch(d, ["KeyBoxText", "LineBoxText"], texts);
        v.forget = function () { key.value = line.value = ""; };
        Win.mount(v);
        Win.run(v);
        size();
        v.frame.focus({ preventScroll: true });
    }

    // -- Pair a Device --
    // AnswerPairDialog.xaml, which PadForge opens with Show
    // (MainWindow.Answer.cs 54), so the page stays live beside it: the QR
    // code that opens the answer page paired, the page's address with the six
    // digits typed in its place, and until when they work. Its one button is
    // the default and the cancel.
    //
    // Left out: the line that says Windows hides this window from screen
    // capture (Answer_Pair_Hidden, 34-35). A page in a browser cannot hide
    // from a capture.
    function openAnswer(v) {
        var d = v.obj;
        v.cancel = v.enter = function () { call(v, "Cancel_Click"); };
        Win.frame(v, W.Answer_Pair_Title, { id: "ad-answer", cls: "ad-answer" });
        var code = S.h("div", "ad-code");
        // Left to right in every language, since a mirrored QR code does not
        // scan (27-33).
        var qr = S.h("img", "ad-qr");
        qr.alt = W.Answer_Pair_Qr;
        qr.width = qr.height = 174;
        code.appendChild(qr);
        // The typed way in, hidden once five wrong codes close it (36-57).
        var typed = S.h("div");
        var open = S.h("div", "ad-open");
        var digits = S.codeDigits("ad-digits");
        var until = S.h("div", "ad-until");
        [open, digits, until].forEach(function (e) { typed.appendChild(e); });
        code.appendChild(typed);
        v.body.appendChild(code);
        v.body.appendChild(saidLine(v, "ad-state", "StateTextText", "StateTextVisible"));
        var close = footButton(v, "", false, function () { v.cancel(); });
        function draw() {
            code.hidden = d.CodePanelVisible !== true;
            var picture = str(d.QrImagePng);
            if (picture) qr.src = picture;
            else qr.removeAttribute("src");
            typed.hidden = d.TypedPanelVisible !== true;
            open.textContent = str(d.OpenTextText);
            digits.show(d.CodeDigits);
            until.textContent = str(d.UntilTextText);
            // Under the QR code the line that says why no digits show keeps
            // the gap the address had (.xaml.cs 133-134).
            v.body.classList.toggle("ad-typed-closed", !code.hidden && typed.hidden);
            close.textContent = str(d.CancelButtonContent) || W.Common_Cancel;
        }
        draw();
        v.src.watch(d, ["CodePanelVisible", "QrImagePng", "TypedPanelVisible", "OpenTextText", "CodeDigits", "UntilTextText",
            "CancelButtonContent"], draw);
        v.forget = function () {
            qr.removeAttribute("src");
            digits.show("");
        };
        Win.beside(v);
        Win.run(v);
        // Its button holds the focus as it opens (.xaml.cs 51-53).
        close.focus({ preventScroll: true });
    }

    // -- Following the box --
    // Each dialog opens as the box puts it on the Dashboard and closes as it
    // goes back to null, wherever the page is, as a dialog stays over
    // PadForge's window. The key's window comes after the one that asks for
    // its name as a window of its own (NetworkAssistantDialog.xaml.cs
    // 57-79), so a new object draws a new window.
    var FOLLOWED = {
        PickDevicesDialog: openPick,
        NetworkAssistantDialog: openAssistant,
        NetworkPortDialog: openPort,
        AnswerPairDialog: openAnswer
    };

    function close(prop, restore) {
        var v = shown[prop];
        if (!v) return;
        delete shown[prop];
        if (v.forget) v.forget();
        Win.unmount(v, restore);
    }

    function sync(engine, prop) {
        var d = engine ? known(engine[prop]) : null, v = shown[prop];
        if (v ? v.obj === d : !d) return;
        var before = v ? v.before : document.activeElement;
        close(prop, !d);
        if (!d) return;
        v = Win.view(d, before);
        v.prop = prop;
        shown[prop] = v;
        FOLLOWED[prop](v);
    }

    var rootSrc = null, liveSrc = null, engineSrc = null;

    function follow(root) {
        [rootSrc, liveSrc, engineSrc].forEach(function (s) { if (s) s.close(); });
        rootSrc = liveSrc = engineSrc = null;
        Kit = window.BoxPadKit;
        Win = window.BoxDialogWindow;
        if (!Kit || !Win) return;
        Object.keys(FOLLOWED).forEach(function (prop) { close(prop, false); });
        function followEngine(live) {
            if (engineSrc) engineSrc.close();
            engineSrc = new Kit.Source();
            var engine = live && known(live.Engine);
            Object.keys(FOLLOWED).forEach(function (prop) {
                if (engine) engineSrc.watch(engine, prop, function () { sync(engine, prop); });
                sync(engine, prop);
            });
        }
        function followLive() {
            if (liveSrc) liveSrc.close();
            liveSrc = new Kit.Source();
            var live = known(root.Live);
            if (live) liveSrc.watch(live, "Engine", function () { followEngine(live); });
            followEngine(live);
        }
        rootSrc = new Kit.Source();
        rootSrc.watch(root, "Live", followLive);
        followLive();
    }

    var M = window.padforge && window.padforge.model;
    if (M && M.onGraph) M.onGraph(follow);
})();
