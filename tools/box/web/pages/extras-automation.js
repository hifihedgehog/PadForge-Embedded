// Extras' Automation page (Views/ExtrasPage.xaml 3109-3570 at bb59658c8)
// and the views it hosts: Reach PadForge From This Network
// (AssistantsWebSwitch.xaml) and Answer From Another Device
// (AssistantsAnswerRow.xaml). extras.js draws its tile and hands it the
// parts every extra's page shares. What it shows is the Dashboard's own
// (DashboardViewModel.Automation.cs and .AutomationPage.cs), with WebAccess,
// AnswerAccess and ScriptsCardModel on it, and a press runs PadForge's
// command or its handler by its name.
//
// Left out, with what each needs that a box cannot have:
// - The rows for the assistant programs on this PC, the line for none and
//   the hint on Add (3237-3307). Add writes PadForge's local helper into a
//   Windows program on the PC that PadForge runs on, and the box runs no
//   such program.
// - Copy Settings and Copy a Message under More, with their lines
//   (3313-3325). Both name that local helper, PadForge.exe --mcp (parity
//   list, MCP helper, Windows-only). An assistant on another PC gets its
//   lines from Add a Network Assistant.
// - Reach PadForge From the Web (AssistantsWebSwitch.xaml 28-40) and the
//   Assistants on the Web card (AssistantsWebCard.xaml). They reach a
//   website through a tunnel program on the PC. PadForge fetches one, by the
//   name of its Windows file (TunnelClient.cs 129-130), and finds the others
//   where the person installed them, which a box offers no way to do.
// The question card over every page and the title bar's connected mark are
// shell/automation.js's, and the dialogs pages/automation-dialogs.js's.
(function () {
    "use strict";

    var S = window.BoxShell, UI = window.BoxUI;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = BoxWords({
        Common_Remove: "Remove", // 66
        Common_Copy: "Copy", // 71
        Common_On: "On", // 77
        Common_Off: "Off", // 78
        Common_More: "More", // 79
        Common_Clear: "Clear", // 109
        Extras_Tile_Automation: "Let launchers, scripts and assistants work with PadForge.", // 458
        Extras_More_Automation: "Other assistants, assistants on the web and on this network", // 464
        Extras_Automation_Title: "Automation", // 653
        Extras_Automation_Card_Level: "What Programs May Do", // 655
        Extras_Automation_Level: "Level", // 656
        Extras_Automation_Card_Assistants: "Assistants", // 665
        Extras_Automation_Card_Scripts: "Scripts", // 667
        Extras_Automation_Library: "Script Library", // 668
        Extras_Automation_SaveLibrary: "Save a Library\u2026", // 669
        Extras_Automation_LibraryHint: "One file for AutoHotkey v2, Python or PowerShell, written where you pick.", // 670
        Extras_Automation_Card_Waiting: "Waiting for You", // 671
        Extras_Automation_Card_Activity: "Activity", // 672
        Extras_Automation_Undo: "Undo", // 673
        Extras_Automation_Note: "While a program at Read or higher is connected, it sees what is pressed on every device, keyboards included.", // 679
        Extras_Automation_Export: "Export\u2026", // 6869
        Extras_Automation_Card_Allowed: "Allowed Programs", // 6908
        Extras_Automation_AllowedHint: "A program that wants Read or more asks once, the first time it connects, and gets the level it asks for, up to the level above. An assistant you add above is allowed by that.", // 6909
        Web_Address_Label: "Address", // 7073
        Web_Allowed_Revoke: "Revoke", // 7089
        Extras_Automation_Scripts_Hint: "Install puts PadForge\u2019s library where that language finds it. A script that loads it reads devices and drives mappings at the level above.", // 7113
        Extras_More_Scripts: "Save a library anywhere", // 7114
        Extras_Automation_Scripts_Installed: "Installed Copies", // 7115
        Extras_Automation_Scripts_RemoveAll: "Remove All", // 7116
        Net_Reach_Label: "Reach PadForge From This Network", // 7144
        Net_Reach_Hint: "An assistant on another PC on this network reaches PadForge with a key you make here, with no tunnel program or outside account. Turning this on asks you first.", // 7145
        Net_Port_Label: "Port", // 7148
        Net_Port_Change: "Change\u2026", // 7149
        Net_NoAddress: "This PC has no address on a private network now.", // 7156
        Net_Keys_Label: "Assistants on This Network", // 7157
        Net_Keys_Hint: "Each assistant gets its own key, with a name and a level up to the one above. The key shows once. Making it here is your consent, so its first call asks you nothing.", // 7163
        Net_Add: "Add a Network Assistant\u2026", // 7164
        Net_Port_Subtitle: "Pick a port from 1024 to 49151. Each assistant\u2019s saved address names the port, so add each one again after the change.", // 7184
        Reach_Label: "Reach", // 7186
        Reach_Pick: "Pick Devices\u2026", // 7189
        Answer_Label: "Answer From Another Device", // 7214
        Answer_Hint: "Answer PadForge\u2019s questions from a phone or another PC while you are away from this one.", // 7215
        Answer_Where: "Works on this network only, through the web controller\u2019s address.", // 7216
        Answer_Pair: "Pair a Device\u2026" // 7217
    });

    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }

    // -- Parts --

    // A text bound to a member, spoken as it changes where polite is set
    // (LiveText.Polite), and shown while o.when holds where it is given.
    function line(src, obj, prop, cls, o) {
        o = o || {};
        var e = S.h(o.tag || "div", cls);
        if (o.polite) e.setAttribute("aria-live", "polite");
        function shown() {
            e.textContent = str(obj[prop]);
            if (o.when) e.hidden = obj[o.when] !== true;
        }
        src.watch(obj, o.when ? [prop, o.when] : prop, shown);
        shown();
        return e;
    }

    // BoolToVisibilityConverter: a part shown while a member holds, or,
    // with not, while it does not.
    function whileOn(src, obj, prop, e, not) {
        function shown() { e.hidden = (obj[prop] === true) === !!not; }
        src.watch(obj, prop, shown);
        shown();
        return e;
    }

    // ExtraButton (205-209) running a command, its words bound where words
    // is { prop }. help is its AutomationProperties.HelpText.
    function press(src, obj, command, words, help) {
        var bound = words && words.prop;
        var b = S.h("button", "ui-button ex-button", bound ? str(obj[bound]) : words);
        b.type = "button";
        window.BoxPadKit.commandButton(src, b, obj, command);
        if (bound) src.watch(obj, bound, function (v) { b.textContent = str(v); });
        if (help) b.setAttribute("aria-description", help);
        return b;
    }

    // A SwitchCheckBox that says On or Off before its track
    // (SwitchLook.ShowState), as an extra's head draws its own.
    function stateSwitch(src, obj, prop, words, help) {
        var on = window.BoxPadKit.switchCheck(src, obj, prop, words);
        if (help) on.querySelector("input").setAttribute("aria-description", help);
        var state = S.h("span", "ex-sw-state");
        state.setAttribute("aria-hidden", "true");
        on.insertBefore(state, on.firstChild);
        whileState();
        function whileState() {
            function shown() {
                var lit = obj[prop] === true;
                state.textContent = lit ? W.Common_On : W.Common_Off;
                state.classList.toggle("on", lit);
            }
            src.watch(obj, prop, shown);
            shown();
        }
        return on;
    }

    // A TextBox that is only read and copied (IsReadOnly).
    function readBox(src, obj, prop, words, cls) {
        var box = window.BoxPadKit.keyboardRing(src, S.h("input", "text-box au-read" + (cls ? " " + cls : "")));
        box.type = "text";
        box.readOnly = true;
        box.spellcheck = false;
        box.setAttribute("aria-label", words);
        function shown() { box.value = str(obj[prop]); }
        src.watch(obj, prop, shown);
        shown();
        return box;
    }

    // An ItemsControl over a list of the box's objects. A row stays for as
    // long as its object is in the list, so a picker that is open and a
    // button that has the focus keep their place as other rows come and go,
    // and each row's Source closes with it. make(item, src) draws one.
    function rowsOf(m, obj, prop, host, make) {
        var rows = Object.create(null);
        function draw() {
            var items = list(obj[prop]).filter(known), kept = Object.create(null);
            items.forEach(function (it, i) {
                var r = rows[it.$id], fresh = !r;
                if (fresh) {
                    var src = new m.kit.Source();
                    r = rows[it.$id] = { src: src, node: make(it, src) };
                }
                kept[it.$id] = true;
                if (host.children[i] !== r.node) host.insertBefore(r.node, host.children[i] || null);
                if (fresh && host.isConnected) UI.upgrade(r.node);
            });
            Object.keys(rows).forEach(function (id) {
                if (kept[id]) return;
                rows[id].src.close();
                rows[id].node.remove();
                delete rows[id];
            });
        }
        m.src.watch(obj, prop, draw);
        m.src.offs.push(function () { Object.keys(rows).forEach(function (id) { rows[id].src.close(); }); });
        draw();
    }

    // ExtraCard (121-123) with its title, 4 over its rows.
    function card(title) {
        var c = S.h("div", "card-border ex-extra-card");
        c.appendChild(S.h("h2", "ex-card-title ex-card-title-alone", title));
        return c;
    }

    // A name at 14 SemiBold, cut short, over its line at 13, which wraps.
    function nameAndLine(src, item, name, more) {
        var words = S.h("div", "au-words");
        words.appendChild(line(src, item, name, "au-name"));
        words.appendChild(line(src, item, "Line", "au-line" + (more ? " " + more : "")));
        return words;
    }

    // An item's reach (3436-3448): the two choices by their place, and Pick
    // Devices while the second holds.
    function reachParts(m, src, item, name) {
        var choices = list(item.ReachChoices).map(function (c, i) { return { text: str(c), value: i }; });
        var combo = m.kit.comboBox(src, item, "SelectedReach", choices, { minWidth: 280, label: W.Reach_Label, byIndex: true });
        combo.setAttribute("aria-description", str(item[name]));
        return [combo, whileOn(src, item, "IsLimited", press(src, item, "PickCommand", W.Reach_Pick, str(item[name])))];
    }

    // -- The page --

    S.automationPage = function (m, x) {
        var P = S.extrasParts, vm = m.vm;
        var page = S.h("section", "ex-extra-page au-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(P.crumb(m, W.Extras_Automation_Title));
        page.appendChild(P.pageHead(m, x, W.Extras_Tile_Automation));
        // Serving or not (3148-3162): the flame is lit while the host
        // answers programs, and the line names the ones connected.
        page.appendChild(P.statusCard(m, "EnableAutomation", "IsAutomationRunning", "AutomationStatus"));
        page.appendChild(levelCard(m, P));
        page.appendChild(waitingCard(m));
        var web = known(vm.WebAccess), answer = known(vm.AnswerAccess), scripts = known(vm.ScriptsCardModel);
        if (web || answer) page.appendChild(assistantsCard(m, web, answer));
        if (scripts) page.appendChild(scriptsCard(m, P, scripts));
        page.appendChild(allowedCard(m));
        page.appendChild(activityCard(m));
        page.appendChild(S.h("div", "ex-small ex-note", W.Extras_Automation_Note));
        return page;
    };

    // What Programs May Do (3164-3180): the four levels, at most 300 wide,
    // its reset, and one line on what the level picked allows.
    function levelCard(m, P) {
        var vm = m.vm, kit = m.kit, c = card(W.Extras_Automation_Card_Level);
        var names = list(vm.AutomationLevelNames).map(function (n, i) { return { text: str(n), value: i }; });
        var combo = kit.comboBox(m.src, vm, "AutomationLevelIndex", names, { width: 300, label: W.Extras_Automation_Level, byIndex: true });
        var r = P.row(m, W.Extras_Automation_Level);
        r.add(kit.fillsSlot(combo, 300), P.reset(m, "AutomationLevel", W.Extras_Automation_Level));
        c.appendChild(r);
        c.appendChild(line(m.src, vm, "AutomationLevelLine", "ex-small au-note", { polite: true }));
        return c;
    }

    // Waiting for You (3182-3225), while a question waits: what it would
    // change, who asks, every line of its detail, and its two answers at the
    // top of the row's end, the refusal first. An answer here closes the
    // question on the card that shows over the pages, and an answer there
    // takes the row away.
    function waitingCard(m) {
        var vm = m.vm, c = card(W.Extras_Automation_Card_Waiting);
        var rows = S.h("div", "au-waits");
        c.appendChild(rows);
        rowsOf(m, vm, "AutomationRequests", rows, function (q, src) {
            var row = S.h("div", "au-wait"), words = S.h("div", "au-words");
            words.appendChild(line(src, q, "Title", "au-name au-wrap"));
            words.appendChild(line(src, q, "From", "ex-small au-from"));
            var detail = S.h("div", "au-detail");
            list(q.Detail).forEach(function (t) { detail.appendChild(S.h("div", "au-line", str(t))); });
            words.appendChild(detail);
            row.appendChild(words);
            var answers = S.h("div", "au-answers");
            answers.appendChild(press(src, q, "DenyCommand", { prop: "DenyWords" }));
            answers.appendChild(press(src, q, "AllowCommand", { prop: "AllowWords" }));
            row.appendChild(answers);
            return row;
        });
        return whileOn(m.src, vm, "HasAutomationRequests", c);
    }

    // Assistants (3227-3336): what the box can carry of it stands under
    // More, the network's switch with its rows, then Answer From Another
    // Device.
    function assistantsCard(m, web, answer) {
        var c = card(W.Extras_Automation_Card_Assistants);
        var more = m.kit.moreRow("Extras.Automation.More", W.Common_More, W.Extras_More_Automation);
        if (web) {
            more.body.appendChild(reachRow(m.src, web, "IsNetworkOn", W.Net_Reach_Label, W.Net_Reach_Hint));
            more.body.appendChild(networkRows(m, web));
        }
        if (answer) more.body.appendChild(answerRow(m, answer));
        c.appendChild(more);
        return c;
    }

    // -- Reach PadForge From This Network (AssistantsWebSwitch.xaml) --

    // The switch's row (42-56): its label, the line on what it does, the
    // switch with its state and its reset, 44 tall at the least with 6 over
    // and under. Turning it on asks first, in the confirm the box raises.
    // The web's row over it is left out, and the line between them with it.
    function reachRow(src, web, prop, label, hint) {
        var r = S.h("div", "au-reach");
        r.appendChild(S.h("span", "ex-label", label));
        r.appendChild(S.h("span", "au-line au-fill", hint));
        r.appendChild(stateSwitch(src, web, prop, label, hint));
        r.appendChild(window.BoxPadKit.settingReset(src, web, "ResetSettingCommand", label, prop));
        return r;
    }

    // A row of the network's part: the label column, 272 with the 12 after
    // the words, then what it holds.
    function netRow(cls) { return S.h("div", "au-net-row" + (cls ? " " + cls : "")); }

    // The rows under the switch while it is on (58-188): the box's own
    // addresses, the port and the keys.
    function networkRows(m, web) {
        var src = m.src, box = S.h("div", "au-net");
        // Address (61-97): one line for each private address, the label on
        // the first alone, each with its Copy.
        var addresses = S.h("div", "au-rule au-net-part au-net-addresses");
        var none = netRow();
        none.appendChild(S.h("span", "ex-label", W.Web_Address_Label));
        none.appendChild(S.h("span", "au-line au-fill", W.Net_NoAddress));
        addresses.appendChild(whileOn(src, web, "ShowsNoAddress", none));
        var lines = S.h("div");
        addresses.appendChild(lines);
        rowsOf(m, web, "NetworkAddresses", lines, function (a, as) {
            var r = netRow("au-net-address");
            r.appendChild(firstLabel(as, a, W.Web_Address_Label));
            r.appendChild(readBox(as, a, "Address", W.Web_Address_Label, "au-address"));
            r.appendChild(S.h("span", "au-space"));
            r.appendChild(press(as, a, "CopyCommand", W.Common_Copy, str(a.Address)));
            return r;
        });
        box.appendChild(addresses);

        // Port with Change, the line on what crosses the network, or why the
        // port is not open, and a note while there is one (99-128).
        var port = S.h("div", "au-rule au-net-part au-net-port"), pr = netRow();
        pr.appendChild(S.h("span", "ex-label", W.Net_Port_Label));
        pr.appendChild(readBox(src, web, "NetworkPortText", W.Net_Port_Label, "au-port"));
        pr.appendChild(S.h("span", "au-space"));
        pr.appendChild(press(src, web, "ChangePortCommand", W.Net_Port_Change, W.Net_Port_Subtitle));
        port.appendChild(pr);
        port.appendChild(line(src, web, "NetworkLine", "au-line au-under", { polite: true }));
        port.appendChild(line(src, web, "NetworkNote", "au-line au-under", { polite: true, when: "HasNetworkNote" }));
        box.appendChild(port);

        // Assistants on This Network (130-187): each key with its reach and
        // Revoke, then the hint and Add a Network Assistant.
        var keys = S.h("div", "au-rule au-net-part au-net-keys"), keyRows = S.h("div");
        keys.appendChild(keyRows);
        rowsOf(m, web, "NetworkKeys", keyRows, function (k, ks) {
            var r = netRow("au-net-key");
            r.appendChild(firstLabel(ks, k, W.Net_Keys_Label));
            r.appendChild(nameAndLine(ks, k, "Name"));
            var parts = S.h("div", "au-parts");
            reachParts(m, ks, k, "Name").forEach(function (p) { parts.appendChild(p); });
            parts.appendChild(press(ks, k, "RevokeCommand", W.Web_Allowed_Revoke, str(k.Name)));
            r.appendChild(parts);
            return r;
        });
        var add = netRow("au-net-add"), label = S.h("span", "ex-label", W.Net_Keys_Label);
        // The label keeps its column while the first key carries its words.
        function labelShown() { label.classList.toggle("au-clear", web.HasNetworkKeys === true); }
        src.watch(web, "HasNetworkKeys", labelShown);
        labelShown();
        add.appendChild(label);
        add.appendChild(S.h("span", "au-line au-fill", W.Net_Keys_Hint));
        add.appendChild(press(src, web, "AddKeyCommand", W.Net_Add, W.Net_Keys_Hint));
        keys.appendChild(add);
        box.appendChild(keys);
        return whileOn(src, web, "IsNetworkOn", box);
    }

    // The label of a list's row, drawn on the first row alone, its column
    // kept on the rest.
    function firstLabel(src, item, words) {
        var label = S.h("span", "ex-label", words);
        function shown() { label.classList.toggle("au-clear", item.IsFirst !== true); }
        src.watch(item, "IsFirst", shown);
        shown();
        return label;
    }

    // -- Answer From Another Device (AssistantsAnswerRow.xaml 14-63) --

    function answerRow(m, answer) {
        var src = m.src, box = S.h("div", "au-rule au-answer");
        var head = S.h("div", "au-answer-row");
        head.appendChild(S.h("span", "ex-label", W.Answer_Label));
        var words = S.h("div", "au-words");
        words.appendChild(S.h("div", "au-line au-soft", W.Answer_Hint));
        words.appendChild(S.h("div", "au-line au-soft", W.Answer_Where));
        head.appendChild(words);
        head.appendChild(press(src, answer, "PairCommand", W.Answer_Pair, W.Answer_Hint));
        box.appendChild(head);
        // Each paired device: its name, when it was paired and last
        // answered, and Remove.
        var devices = S.h("div");
        box.appendChild(devices);
        rowsOf(m, answer, "Devices", devices, function (d, ds) {
            var r = S.h("div", "au-answer-device");
            r.appendChild(S.h("span", "ex-label"));
            r.appendChild(nameAndLine(ds, d, "Name", "au-soft"));
            r.appendChild(press(ds, d, "RemoveCommand", W.Common_Remove, str(d.Name)));
            return r;
        });
        return whileOn(src, answer, "ShowsRow", box);
    }

    // -- Scripts (3345-3412) --

    // A row for each library with its state and its button, then under More
    // Save a Library and Remove All. PadForge's Save box offers the
    // libraries as its file types, one for each (ExtrasPage.xaml.cs
    // 325-359). A browser's has no types, so the button opens those names as
    // its menu, and the file picked goes to the computer's own downloads.
    function scriptsCard(m, P, scripts) {
        var src = m.src, vm = m.vm, kit = m.kit, c = card(W.Extras_Automation_Card_Scripts);
        var rows = S.h("div", "au-list");
        c.appendChild(rows);
        rowsOf(m, scripts, "Rows", rows, function (l, ls) {
            var r = S.h("div", "au-row");
            r.appendChild(nameAndLine(ls, l, "Name"));
            var b = press(ls, l, "PressCommand", { prop: "ButtonWords" }, str(l.Name));
            function idle() { b.setEnabled(l.IsIdle !== false); }
            ls.watch(l, "IsIdle", idle);
            idle();
            r.appendChild(whileOn(ls, l, "HasButton", b));
            return r;
        });
        c.appendChild(S.h("div", "ex-small au-hint", W.Extras_Automation_Scripts_Hint));

        var more = kit.moreRow("Extras.Scripts.More", W.Common_More, W.Extras_More_Scripts);
        var save = P.row(m, W.Extras_Automation_Library);
        var button = S.h("button", "ui-button ex-button", W.Extras_Automation_SaveLibrary);
        button.type = "button";
        button.setAttribute("aria-haspopup", "menu");
        function offered() { button.disabled = !src.has(vm, "SaveAutomationLibrary_Click") || !list(vm.AutomationLibraryNames).length; }
        button.addEventListener("click", function () {
            kit.contextMenu(button, list(vm.AutomationLibraryNames).map(function (name, i) {
                return {
                    words: str(name), enabled: true,
                    run: function () { src.invoke(vm, "SaveAutomationLibrary_Click", { index: i }); }
                };
            }));
        });
        src.watch(vm, "AutomationLibraryNames", offered);
        offered();
        save.add(button);
        more.body.appendChild(save);
        more.body.appendChild(S.h("div", "ex-small au-note", W.Extras_Automation_LibraryHint));
        var installed = P.row(m, W.Extras_Automation_Scripts_Installed);
        installed.add(press(src, scripts, "RemoveAllCommand", W.Extras_Automation_Scripts_RemoveAll));
        more.body.appendChild(whileOn(src, scripts, "AnyInstalled", installed));
        more.body.appendChild(line(src, scripts, "Note", "ex-small au-note", { polite: true, when: "HasNote" }));
        c.appendChild(more);
        return c;
    }

    // -- Allowed Programs (3414-3462) --

    // Each program the user let in at Read or above, with its reach and
    // Remove, while the list holds one.
    function allowedCard(m) {
        var vm = m.vm, c = card(W.Extras_Automation_Card_Allowed);
        var rows = S.h("div", "au-list");
        c.appendChild(rows);
        rowsOf(m, vm, "AllowedPrograms", rows, function (p, ps) {
            var r = S.h("div", "au-row"), parts = S.h("div", "au-parts");
            r.appendChild(nameAndLine(ps, p, "Name"));
            reachParts(m, ps, p, "Name").forEach(function (e) { parts.appendChild(e); });
            parts.appendChild(press(ps, p, "RemoveCommand", W.Common_Remove, str(p.Name)));
            r.appendChild(parts);
            return r;
        });
        c.appendChild(S.h("div", "ex-small au-hint", W.Extras_Automation_AllowedHint));
        return whileOn(m.src, vm, "HasAllowedPrograms", c);
    }

    // -- Activity (3464-3567) --

    // The calls programs made, newest first, while there is one: Export
    // writes the record to a file, and Clear empties it. The list grows to
    // 288 and then scrolls inside the card. PadForge keeps up to 100,000 and
    // draws only the rows in view (VirtualizingStackPanel). The box sends
    // the newest 200 (AutomationActivityPage), and Export writes them all.
    function activityCard(m) {
        var vm = m.vm, src = m.src, kit = m.kit, c = S.h("div", "card-border ex-extra-card");
        var head = S.h("div", "ex-card-head");
        head.appendChild(S.h("h2", "ex-card-title", W.Extras_Automation_Card_Activity));
        var ends = S.h("div", "au-ends");
        ends.appendChild(press(src, vm, "ExportAutomationActivity_Click", W.Extras_Automation_Export));
        var clear = S.h("button", "ui-button quiet-reset reset-all", W.Common_Clear);
        clear.type = "button";
        clear.setAttribute("data-ui", "ResetAllButton");
        kit.commandButton(src, clear, vm, "ClearAutomationActivityCommand");
        ends.appendChild(clear);
        head.appendChild(ends);
        c.appendChild(head);
        c.appendChild(line(src, vm, "AutomationActivityDropped", "ex-small au-dropped", { polite: true, when: "HasAutomationActivityDropped" }));
        var scroll = S.h("div", "au-calls");
        scroll.setAttribute("data-ui", "ScrollViewer");
        scroll.setAttribute("role", "list");
        scroll.setAttribute("aria-label", W.Extras_Automation_Card_Activity);
        scroll.tabIndex = 0;
        var rows = S.h("div");
        scroll.appendChild(rows);
        c.appendChild(scroll);
        rowsOf(m, vm, "AutomationActivityPage", rows, callRow);
        return whileOn(src, vm, "HasAutomationActivity", c);
    }

    // A line of it (3503-3563), 36 tall at the least: the time in 90, the
    // program in 150, what it asked with Open or Close after a run of the
    // same calls, what came of it, and Undo on the newest line of a run of
    // changes. Under the row stands the program's file by its full path and
    // its signer, then an open run's calls by their times, in a list that
    // scrolls past 160.
    function callRow(call, src) {
        var g = S.h("div", "au-call");
        g.setAttribute("role", "listitem");
        g.appendChild(line(src, call, "Time", "au-call-time"));
        g.appendChild(line(src, call, "Program", "au-call-program"));
        var asked = S.h("div", "au-call-asked");
        asked.appendChild(line(src, call, "Asked", "", { tag: "span" }));
        var open = S.h("button", "ex-link au-call-open");
        open.type = "button";
        window.BoxPadKit.commandButton(src, open, call, "OpenCommand");
        function openWords() {
            open.textContent = str(call.OpenWords);
            open.setAttribute("aria-expanded", call.IsOpen === true ? "true" : "false");
        }
        src.watch(call, ["OpenWords", "IsOpen"], openWords);
        openWords();
        asked.appendChild(whileOn(src, call, "IsRun", open));
        g.appendChild(asked);
        g.appendChild(line(src, call, "Result", "au-call-result"));
        var undo = press(src, call, "UndoCommand", W.Extras_Automation_Undo);
        undo.classList.add("au-call-undo");
        g.appendChild(whileOn(src, call, "CanUndo", undo));
        g.appendChild(line(src, call, "ProgramImage", "au-call-image", { when: "HasProgramImage" }));
        var times = S.h("div", "au-call-times");
        times.tabIndex = 0;
        function timesShown() {
            var on = call.IsOpen === true;
            times.hidden = !on;
            times.textContent = "";
            if (on) list(call.CallTimes).forEach(function (t) { times.appendChild(S.h("div", null, str(t))); });
        }
        src.watch(call, ["IsOpen", "CallTimes"], timesShown);
        timesShown();
        g.appendChild(times);
        return g;
    }
})();
