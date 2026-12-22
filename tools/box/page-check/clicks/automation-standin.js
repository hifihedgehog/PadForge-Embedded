// Draws Automation from made-up objects and answers its presses as the box
// would, so every part of the page runs with no program at hand to ask for
// anything. The switch and the levels are the
// box's own, and the rest is a stand-in: the question card and the Waiting
// for You card (AutomationRequestCard.xaml, ExtrasPage.xaml 3182-3225), the
// network door with its port and keys (AssistantsWebSwitch.xaml 42-188,
// NetworkPortDialog.xaml, NetworkAssistantDialog.xaml), Allowed Programs
// with Pick Devices (3414-3462, PickDevicesDialog.xaml), Scripts, Activity,
// Answer From Another Device (AssistantsAnswerRow.xaml,
// AnswerPairDialog.xaml) and the title bar's connected mark (MainWindow.xaml
// 141-168), all at bb59658c8. No unit counts as clicked on the box by this
// run, so it hands back notes and no records.
//
// args.stop names the part to end on, so the run's picture shows it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    var ID = 9000000, calls = [], sets = [], answers = Object.create(null);
    var realSet = M.set, realInvoke = M.invoke;
    function engine() { return M.root().Live.Engine; }
    function made(type, members, commands) {
        var o = { $id: ++ID, $type: type, $commands: commands || [] };
        Object.keys(members || {}).forEach(function (k) { o[k] = members[k]; });
        return o;
    }
    function put(o, prop, value) { M.receive({ op: "change", id: o.$id, prop: prop, value: value }); }
    function $(sel, at) { return (at || document).querySelector(sel); }
    function all(sel, at) { return Array.prototype.slice.call((at || document).querySelectorAll(sel)); }
    function text(e) { return e ? e.textContent : null; }
    function need(ok, what) { if (!ok) throw new Error(what); }
    function near(a, b, by) { return Math.abs(a - b) <= (by == null ? 1 : by); }
    function shown(e) { return !!e && e.getClientRects().length > 0; }
    function box(e) { return e.getBoundingClientRect(); }
    function called(name) { return calls.filter(function (c) { return c.name === name; }); }
    function buttons(at, words) { return all("button", at).filter(function (b) { return shown(b) && b.textContent.trim() === words; }); }
    function button(at, words) { var b = buttons(at, words); if (b.length !== 1) throw new Error(b.length + " buttons say " + words); return b[0]; }
    function cardOf(title) { return all("#page-extras .ex-extra-card").filter(function (c) { return shown(c) && text($("h2", c)) === title; })[0]; }
    function stopAt(name) { if (args.stop === name) throw { stopped: name }; }
    function passed(what) { out.notes.push("passed: " + what); }

    // What the stand-in answers. A set of a member writes it back, as the
    // box does, and a call runs answers[name].
    M.set = function (o, prop, value) {
        if (!(o.$id > 9000000)) return realSet.call(M, o, prop, value);
        sets.push({ type: o.$type, prop: prop, value: value });
        put(o, prop, value);
        if (answers["set " + prop]) answers["set " + prop](o, value);
    };
    M.invoke = function (o, name, arg) {
        if (!(o.$id > 9000000) && !answers["own " + name]) return realInvoke.call(M, o, name, arg);
        calls.push({ type: o.$type, name: name, arg: arg === undefined ? null : arg, id: o.$id });
        var run = answers[name] || answers["own " + name];
        if (run) run(o, arg);
    };

    var engineCommands = null;
    try {
        await B.waitFor(function () { return M.root() && M.root().Live && M.root().Live.Engine; }, 25000, "the box's state");
        var e = engine(), root = M.root();
        engineCommands = e.$commands;

        // -- The switch and the levels, on the box's own objects --
        S.openAutomation();
        await B.waitFor(function () { return shown($("#page-extras .au-page")); }, 5000, "the Automation page");
        var page = $("#page-extras .au-page");
        out.notes.push("cards " + all(".ex-extra-card h2", page).filter(shown).map(text).join(", "));
        var sw = $("input[type=checkbox]", page);
        need(sw, "no switch");
        var was = e.EnableAutomation === true;
        B.click(sw.closest(".switch-check-box") || sw, "Allow Outside Programs");
        await B.waitFor(function () { return (e.EnableAutomation === true) !== was; }, 5000, "the switch to turn over on the box");
        B.click(sw.closest(".switch-check-box") || sw, "Allow Outside Programs");
        await B.waitFor(function () { return (e.EnableAutomation === true) === was; }, 5000, "the switch to turn back on the box");
        passed("Automation's switch sets EnableAutomation on the box and takes it back");
        var level = cardOf("What Programs May Do"), select = $("select", level), first = e.AutomationLevelIndex;
        need(select.options.length === 4, "the list holds " + select.options.length + " levels");
        var said = [];
        for (var i = 0; i < 4; i++) {
            await B.comboPick(select, function (o) { return o.value === String(i); }, "Level");
            await B.waitFor(function () { return e.AutomationLevelIndex === i; }, 5000, "level " + i + " on the box");
            await B.waitFor(function () { return text($(".au-note", level)) === e.AutomationLevelLine; }, 3000, "level " + i + "'s line");
            said.push(select.options[i].textContent);
        }
        need(all(".au-note", level).length === 1, "the level has one line");
        await B.comboPick(select, function (o) { return o.value === String(first); }, "Level");
        await B.waitFor(function () { return e.AutomationLevelIndex === first; }, 5000, "the level put back");
        passed("the four levels " + said.join(", ") + " each set AutomationLevelIndex on the box and change the line under the list");
        out.notes.push("Level's list is " + Math.round(box(select.boxCombo.box).width) + " wide");
        stopAt("page");

        // -- The stand-in's objects --
        function ask(id, title, from, detail, o) {
            o = o || {};
            return made("AutomationRequestItem", {
                Id: id, Title: title, From: from, Detail: detail, HasCode: !!o.code, CodeLead: o.lead || null, Code: o.code || null,
                CodeAfter: o.after || null, DenyWords: o.deny || "Don\u2019t Allow", AllowWords: o.allow || "Allow",
                CardDetail: detail.slice(0, 4), CardDetailRest: detail.length > 4 ? "and " + (detail.length - 4) + " more" : null
            }, ["DenyCommand", "AllowCommand"]);
        }
        var q1 = ask(1, "Change 5 settings on Controller 1?", "TestTool.exe", ["One", "Two", "Three", "Four", "Five"]);
        var q2 = ask(2, "Let a new assistant in?", "From the web", ["A detail"], { code: "123 456", lead: "Its sign-in page shows", after: "Allow it only when the two match.", allow: "Allow" });
        var card = made("AutomationRequestCard", { Shown: null, PositionTextText: "", TimeTextText: "", DenyButtonContent: "", AllowButtonContent: "", AllowButtonStyle: "DialogButton" });
        put(e, "AutomationRequestCard", card);
        function questions(list) {
            put(e, "AutomationRequests", list);
            put(e, "HasAutomationRequests", list.length > 0);
            put(card, "PositionTextText", list.length > 1 ? "1 of " + list.length : "");
            put(card, "TimeTextText", list.length ? "No answer in 1:59 is a no." : "");
            put(card, "DenyButtonContent", list.length ? list[0].DenyWords : "");
            put(card, "AllowButtonContent", list.length ? list[0].AllowWords : "");
            put(card, "AllowButtonStyle", list.length && !list[0].HasCode ? "DialogPrimaryButton" : "DialogButton");
            put(card, "Shown", list[0] || null);
        }
        function answered(o) { questions(engine().AutomationRequests.filter(function (q) { return q !== o; })); }
        answers.AllowCommand = answers.DenyCommand = answered;

        // -- The question card --
        need(!shown($(".request-card")), "a card shows with no question");
        need(!cardOf("Waiting for You"), "Waiting for You shows with no question");
        var focus = document.activeElement;
        questions([q1, q2]);
        await B.waitFor(function () { return shown($(".request-card")); }, 3000, "the card");
        var c = $(".request-card"), r = box(c);
        need(document.activeElement === focus, "the card took the focus");
        need(near(r.width, 384), "the card is " + r.width + " wide");
        need(near(innerWidth - r.right, 18) && near(innerHeight - r.bottom, 22), "the card stands " + (innerWidth - r.right) + " and " + (innerHeight - r.bottom) + " from the corner");
        need(text($(".request-app", c)) === "PadForge" && text($(".request-place", c)) === "1 of 2", "the card's head");
        need(text($(".request-title", c)) === q1.Title && text($(".request-from", c)) === q1.From, "the card's title and who asks");
        need(all(".request-detail > .request-line", c).length === 4 && text($(".request-rest", c)) === "and 1 more", "the card's lines");
        need(!shown($(".request-code", c)), "a code shows for a change");
        var foot = all(".request-foot button", c);
        need(foot.length === 2 && text(foot[0]) === "Don\u2019t Allow" && text(foot[1]) === "Allow", "the card's two answers");
        need(foot[1].classList.contains("ember-primary") && !foot[0].classList.contains("ember-primary"), "the answers' looks");
        need(near(box(foot[1]).left - box(foot[0]).right, 10) && near(box(foot[0]).height, 36), "the answers' places");
        passed("a question stands on the card at the bottom right, 384 wide, with its place in the queue, four lines and how many more, and takes no focus");
        stopAt("card");
        var waiting = cardOf("Waiting for You");
        need(waiting && all(".au-wait", waiting).length === 2, "Waiting for You lists both");
        need(all(".au-detail > .au-line", $(".au-wait", waiting)).length === 5, "Waiting for You shows every line");
        B.click(foot[1], "Allow");
        await B.waitFor(function () { return text($(".request-title", c)) === q2.Title; }, 3000, "the second question");
        need(called("AllowCommand").length === 1 && called("AllowCommand")[0].id === q1.$id, "Allow answered the question shown");
        need(shown($(".request-code", c)) && $(".request-digits", c).children.length === 7 && $(".request-digits", c).getAttribute("aria-label") === "123 456", "the sign-in's digits");
        need(!shown($(".request-detail", c)) && text($(".request-place", c)) === "", "a sign-in's card shows its details");
        need(!all(".request-foot button", c)[1].classList.contains("ember-primary"), "a sign-in's Allow is in the ember look");
        need(all(".au-wait", waiting).length === 1, "the page still lists the answered question");
        stopAt("code");
        B.click(button(waiting, "Don\u2019t Allow"), "Don't Allow on the page");
        await B.waitFor(function () { return !shown(c); }, 3000, "the card to go");
        need(called("DenyCommand").length === 1 && called("DenyCommand")[0].id === q2.$id, "Don't Allow answered the question");
        need(!cardOf("Waiting for You"), "Waiting for You stays with no question");
        passed("Allow on the card and Don't Allow on the page each answer their question, which leaves both places");

        // -- The network door --
        var web = made("WebAccessViewModel", {
            IsNetworkOn: false, IsOn: false, ShowsNoAddress: false, NetworkPortText: "17394", NetworkLine: "Off", HasNetworkNote: false, NetworkNote: null,
            HasNetworkKeys: false, NetworkKeys: [],
            NetworkAddresses: [made("NetworkAddressItem", { Address: "http://10.42.0.3:17394/mcp", IsFirst: true }, ["CopyCommand"]),
                made("NetworkAddressItem", { Address: "http://10.42.0.4:17394/mcp", IsFirst: false }, ["CopyCommand"])]
        }, ["ResetSettingCommand", "ChangePortCommand", "AddKeyCommand"]);
        var device = made("AnswerDeviceItem", { Id: "a", Name: "Phone", Line: "Paired today" }, ["RemoveCommand"]);
        var answer = made("AnswerAccessViewModel", { ShowsRow: true, HasDevices: true, Devices: [device] }, ["PairCommand"]);
        var scripts = made("ScriptLibraryRows", {
            Rows: [made("ScriptLibraryRow", { Name: "Python", Line: "Not installed", HasButton: true, ButtonWords: "Install", IsIdle: true }, ["PressCommand"])],
            AnyInstalled: false, HasNote: false, Note: null
        }, ["RemoveAllCommand"]);
        put(e, "WebAccess", web);
        put(e, "AnswerAccess", answer);
        put(e, "ScriptsCardModel", scripts);
        put(e, "AutomationLibraryNames", ["AutoHotkey v2", "Python"]);
        put(e, "$commands", engineCommands.concat(["SaveAutomationLibrary_Click", "ExportAutomationActivity_Click"]));
        // The page draws these cards from the objects it finds as it is
        // built, so it is opened again.
        S.go("#/home");
        await B.waitFor(function () { return !shown(page); }, 3000, "Home");
        window.dispatchEvent(new Event("hashchange"));
        M.receive({ op: "graph", root: root });
        await B.sleep(300);
        S.openAutomation();
        await B.waitFor(function () { return shown($("#page-extras .au-page")); }, 5000, "the Automation page again");
        e = engine();
        page = $("#page-extras .au-page");
        out.notes.push("with the stand-in: " + all(".ex-extra-card h2", page).filter(shown).map(text).join(", "));
        var assistants = cardOf("Assistants");
        need(assistants, "no Assistants card");
        if (!shown($(".au-reach", assistants))) B.click($(".fold-head", assistants), "More");
        await B.waitFor(function () { return shown($(".au-reach", assistants)); }, 3000, "Assistants' More open");
        var net = $(".au-net", assistants);
        need(!shown(net), "the network's rows show while it is off");
        B.click($(".au-reach .switch-check-box", assistants), "Reach PadForge From This Network");
        await B.waitFor(function () { return shown(net); }, 3000, "the network's rows");
        need(sets.some(function (x) { return x.prop === "IsNetworkOn" && x.value === true; }), "the switch set nothing");
        need(all(".au-net-address", net).length === 2 && all(".au-address", net).map(function (x) { return x.value; }).join() === "http://10.42.0.3:17394/mcp,http://10.42.0.4:17394/mcp", "the addresses");
        B.click(buttons(net, "Copy")[1], "the second address's Copy");
        need(called("CopyCommand").length === 1 && called("CopyCommand")[0].id === web.NetworkAddresses[1].$id, "Copy took another address");
        stopAt("network");

        // The port.
        answers.ChangePortCommand = function () {
            put(e, "NetworkPortDialog", made("NetworkPortDialog", { PortBoxText: "17394", ErrorTextText: null, ErrorTextVisible: false }, ["Ok_Click", "Cancel"]));
        };
        answers.Ok_Click = function (o, arg) {
            if (o.$type === "NetworkPortDialog") {
                if (!/^\d+$/.test(arg.port) || +arg.port < 1024 || +arg.port > 49151) {
                    put(o, "ErrorTextText", "A port from 1024 to 49151.");
                    put(o, "ErrorTextVisible", true);
                    return;
                }
                put(web, "NetworkPortText", arg.port);
                put(e, "NetworkPortDialog", null);
            } else {
                put(e, "PickDevicesDialog", null);
            }
        };
        questions([q1]);
        need(shown($(".request-card")), "the card before a dialog");
        B.click(button(net, "Change\u2026"), "Change");
        await B.waitFor(function () { return $(".ad-port"); }, 3000, "the port's dialog");
        var dlg = $(".pr-dialog.ad-port"), port = $("input", dlg);
        need(!shown($(".request-card")), "the card stands over a modal dialog");
        need(document.activeElement === port && port.value === "17394", "the port's box has the focus and the port");
        need(near(box(dlg).width, 560) && near(box(port).width, 100), "the port's sizes " + box(dlg).width + " and " + box(port).width);
        need(!shown($(".ad-error", dlg)), "a fault shows at first");
        port.value = "80";
        B.click(button(dlg, "OK"), "OK");
        await B.waitFor(function () { return shown($(".ad-error", dlg)); }, 3000, "what the port's box takes");
        need(called("Ok_Click").slice(-1)[0].arg.port === "80", "the port sent");
        need(near(box($(".ad-error", dlg)).left - box($(".pr-dlg-body", dlg)).left, 182, 2), "the fault stands at " + (box($(".ad-error", dlg)).left - box($(".pr-dlg-body", dlg)).left));
        stopAt("port");
        port.value = "20000";
        B.click(button(dlg, "OK"), "OK again");
        await B.waitFor(function () { return !$(".ad-port"); }, 3000, "the port's dialog to close");
        need($(".au-port", net).value === "20000", "the port's row");
        need(shown($(".request-card")), "the card after the dialog");
        questions([]);
        passed("the network door's switch shows its addresses, each with its Copy, and Change asks for a port, says what it takes and keeps the one given. The question card hides while the dialog is open");

        // A key.
        answers.AddKeyCommand = function () {
            put(e, "NetworkAssistantDialog", made("NetworkAssistantDialog", {
                TitleText: "Add a Network Assistant", SubtitleText: "Name it.", AskPanelVisible: true, KeyPanelVisible: false,
                LevelBoxItems: ["Commands", "Read"], LevelBoxSelectedIndex: 1, ErrorTextText: null, ErrorTextVisible: false,
                KeyBoxText: "", HostBoxItems: [], HostBoxSelectedIndex: -1, LineBoxText: "", LineHintText: ""
            }, ["Make_Click", "Cancel"]));
        };
        answers.Make_Click = function (o, arg) {
            if (!arg.name.trim()) {
                put(o, "ErrorTextText", "Give it a name.");
                put(o, "ErrorTextVisible", true);
                return;
            }
            put(web, "NetworkKeys", [made("NetworkKeyItem", {
                Id: "k", Name: arg.name, Line: "Read, not used yet", IsFirst: true, ReachChoices: ["All devices", "The devices you pick"], SelectedReach: 0, IsLimited: false
            }, ["PickCommand", "RevokeCommand"])]);
            put(web, "HasNetworkKeys", true);
            put(e, "NetworkAssistantDialog", made("NetworkAssistantDialog", {
                TitleText: "The Key for " + arg.name, SubtitleText: "Copy it now.", AskPanelVisible: false, KeyPanelVisible: true,
                LevelBoxItems: [], LevelBoxSelectedIndex: -1, ErrorTextText: null, ErrorTextVisible: false,
                KeyBoxText: "made-up-key", HostBoxItems: ["A host", "Another"], HostBoxSelectedIndex: 0,
                LineBoxText: "host add padforge http://10.42.0.3:20000/mcp --header \"Authorization: Bearer made-up-key\"", LineHintText: "Run it on the other PC."
            }, ["Host_Changed", "CopyKey_Click", "CopyLine_Click", "Done_Click"]));
        };
        answers.Host_Changed = function (o, arg) { put(o, "HostBoxSelectedIndex", arg.index); put(o, "LineBoxText", "line " + arg.index); };
        answers.CopyKey_Click = function (o) { put(o, "LineHintText", "Copied."); };
        answers.Done_Click = answers.Cancel = function (o) { put(e, o.$type, null); };
        answers.RevokeCommand = function () { put(web, "HasNetworkKeys", false); put(web, "NetworkKeys", []); };
        B.click(button(net, "Add a Network Assistant\u2026"), "Add a Network Assistant");
        dlg = await B.waitFor(function () { return $(".pr-dialog.ad-net"); }, 3000, "Add a Network Assistant");
        need(near(box(dlg).width, 600), "the dialog is " + box(dlg).width + " wide");
        var name = $("input", dlg);
        need(document.activeElement === name && name.maxLength === 40, "the name's box");
        need(near(box($("select", dlg).boxCombo.box).width, 260), "the level's list is " + box($("select", dlg).boxCombo.box).width + " wide");
        B.click(button(dlg, "Make Key"), "Make Key with no name");
        await B.waitFor(function () { return shown($(".ad-error", dlg)); }, 3000, "the name asked for");
        name.value = "Desk PC";
        await B.comboPick($("select", dlg), function (o) { return o.value === "0"; }, "the key's level");
        stopAt("key-ask");
        B.click(button(dlg, "Make Key"), "Make Key");
        await B.waitFor(function () { return $(".pr-dialog.ad-net") && $(".ad-paste"); }, 3000, "the key");
        need(called("Make_Click").slice(-1)[0].arg.name === "Desk PC" && called("Make_Click").slice(-1)[0].arg.level === 0, "the name and the level sent");
        dlg = $(".pr-dialog.ad-net");
        need($(".text-box", dlg).value === "made-up-key" && $(".text-box", dlg).readOnly, "the key's box");
        need(near(box($("select", dlg).boxCombo.box).width, 180), "the assistant's list is " + box($("select", dlg).boxCombo.box).width + " wide");
        var paste = $(".ad-paste", dlg);
        need(paste.scrollHeight <= paste.clientHeight + 1, "the line's box hides part of its text");
        stopAt("key");
        B.click(buttons(dlg, "Copy")[0], "the key's Copy");
        await B.waitFor(function () { return text($(".ad-hint", dlg)) === "Copied."; }, 3000, "what Copy says");
        await B.comboPick($("select", dlg), function (o) { return o.value === "1"; }, "the assistant");
        await B.waitFor(function () { return paste.value === "line 1"; }, 3000, "the other assistant's line");
        B.click(button(dlg, "Done"), "Done");
        await B.waitFor(function () { return !$(".pr-dialog.ad-net"); }, 3000, "the key's window to close");
        need($(".text-box", dlg).value === "" && paste.value === "", "the key stays in the page");
        var key = $(".au-net-key", net);
        need(shown(key) && text($(".au-name", key)) === "Desk PC", "the key's row");
        passed("Add a Network Assistant asks for a name and a level, shows the key once with its line for the assistant picked, and the key leaves the page as it closes");

        // Its reach.
        answers["set SelectedReach"] = function (o, v) { put(o, "IsLimited", v === 1); };
        answers.PickCommand = function (o) {
            put(e, "PickDevicesDialog", made("PickDevicesDialog", {
                SubtitleText: "For " + o.Name, NoneTextVisible: false, DeviceListItems: [{ Name: "Pad A", Picked: true }, { Name: "Pad B", Picked: false }]
            }, ["Ok_Click", "Cancel"]));
        };
        need(buttons(key, "Pick Devices\u2026").length === 0, "Pick Devices shows for every device");
        await B.comboPick($("select", key), function (o) { return o.value === "1"; }, "Reach");
        await B.waitFor(function () { return buttons(key, "Pick Devices\u2026").length === 1; }, 3000, "Pick Devices");
        B.click(button(key, "Pick Devices\u2026"), "Pick Devices");
        dlg = await B.waitFor(function () { return $(".pr-dialog.ad-pick"); }, 3000, "Pick Devices' window");
        need(near(box(dlg).width, 520), "Pick Devices is " + box(dlg).width + " wide");
        var ticks = all("input[type=checkbox]", dlg);
        need(ticks.length === 2 && ticks[0].checked && !ticks[1].checked && document.activeElement === ticks[0], "the devices' checks");
        ticks[1].click();
        stopAt("pick");
        B.click(button(dlg, "OK"), "OK");
        await B.waitFor(function () { return !$(".pr-dialog.ad-pick"); }, 3000, "Pick Devices to close");
        need(JSON.stringify(called("Ok_Click").slice(-1)[0].arg) === '{"picked":[0,1]}', "the devices sent " + JSON.stringify(called("Ok_Click").slice(-1)[0].arg));
        B.click(button(key, "Revoke"), "Revoke");
        await B.waitFor(function () { return all(".au-net-key", net).length === 0; }, 3000, "the key to go");
        passed("a key's reach shows Pick Devices for the devices picked alone, whose checks go back by their places, and Revoke takes the key away");

        // -- Answer From Another Device --
        answers.PairCommand = function () {
            put(e, "AnswerPairDialog", made("AnswerPairDialog", {
                CodePanelVisible: true, QrImagePng: "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
                OpenTextText: "Or open the address and type", TypedPanelVisible: true, CodeDigits: "123 456", UntilTextText: "Until 1:00 AM",
                StateTextVisible: false, StateTextText: "", CancelButtonContent: "Cancel"
            }, ["Cancel_Click"]));
        };
        answers.Cancel_Click = function () { put(e, "AnswerPairDialog", null); };
        var row = $(".au-answer", assistants);
        need(shown(row) && text($(".au-answer-device .au-name", row)) === "Phone", "the answering device's row");
        B.click(button(row, "Pair a Device\u2026"), "Pair a Device");
        dlg = await B.waitFor(function () { return $(".pr-dialog.ad-answer"); }, 3000, "Pair a Device's window");
        need(near(box(dlg).width, 420) && near(box($(".ad-qr", dlg)).width, 174) && near(box($(".ad-qr", dlg)).height, 174), "Pair a Device's sizes");
        need($(".ad-digits", dlg).children.length === 7 && document.activeElement === button(dlg, "Cancel"), "Pair a Device's digits and focus");
        need(!$("#pages").hasAttribute("inert"), "the page is turned off beside Pair a Device");
        stopAt("answer");
        var pairing = e.AnswerPairDialog;
        put(pairing, "TypedPanelVisible", false);
        put(pairing, "StateTextText", "The typed code is closed.");
        put(pairing, "StateTextVisible", true);
        put(pairing, "CancelButtonContent", "Close");
        need(!shown($(".ad-digits", dlg)) && shown($(".ad-state", dlg)) && near(box($(".ad-state", dlg)).top - box($(".ad-qr", dlg)).bottom, 14), "the typed code closed");
        B.click(button(dlg, "Close"), "Close");
        await B.waitFor(function () { return !$(".pr-dialog.ad-answer"); }, 3000, "Pair a Device to close");
        passed("Pair a Device stands beside the page with its code and digits, and says when the typed code closed");

        // -- Allowed Programs --
        var program = made("AllowedProgramItem", {
            Name: "TestTool.exe", Line: "Read, allowed today", ReachChoices: ["All devices", "The devices you pick"], SelectedReach: 0, IsLimited: false
        }, ["PickCommand", "RemoveCommand"]);
        need(!cardOf("Allowed Programs"), "Allowed Programs shows with none");
        put(e, "AllowedPrograms", [program]);
        put(e, "HasAllowedPrograms", true);
        answers.RemoveCommand = function (o) {
            if (o === device) { put(answer, "Devices", []); put(answer, "HasDevices", false); return; }
            put(e, "HasAllowedPrograms", false);
            put(e, "AllowedPrograms", []);
        };
        var allowed = await B.waitFor(function () { return cardOf("Allowed Programs"); }, 3000, "Allowed Programs");
        need(text($(".au-name", allowed)) === "TestTool.exe", "the program's row");
        allowed.scrollIntoView({ block: "center" });
        stopAt("allowed");
        B.click(button(allowed, "Remove"), "Remove");
        await B.waitFor(function () { return !cardOf("Allowed Programs"); }, 3000, "Allowed Programs to go");
        passed("an allowed program's row and its Remove, which empties the card");

        // -- Scripts --
        // A row that installs a library in a PC user's folder stays out,
        // whatever the box says of it (web/pages/extras-automation.js, its
        // head).
        var card3 = cardOf("Scripts");
        put(scripts, "AnyInstalled", true);
        need(!buttons(card3, "Install").length && !buttons(card3, "Remove").length, "Scripts offers an install");
        if (!buttons(card3, "Save a Library\u2026").length) B.click($(".fold-head", card3), "Scripts' More");
        await B.waitFor(function () { return buttons(card3, "Save a Library\u2026").length === 1; }, 3000, "Scripts' More open");
        answers["own SaveAutomationLibrary_Click"] = function () { };
        B.click(button(card3, "Save a Library\u2026"), "Save a Library");
        var menu = await B.waitFor(function () { return all("[role=menuitem]").filter(shown); }, 3000, "the libraries' menu");
        need(menu.length === 2, "the menu holds " + menu.length);
        stopAt("scripts");
        menu[1].click();
        await B.waitFor(function () { return called("SaveAutomationLibrary_Click").length === 1; }, 3000, "the library saved");
        need(called("SaveAutomationLibrary_Click")[0].arg.index === 1, "another library saved");
        need(!buttons(card3, "Remove All").length, "Scripts shows Remove All");
        passed("Scripts offers no install, and Save a Library's menu saves the library picked");

        // -- Activity --
        function call(n, o) {
            return made("AutomationActivityItem", Object.assign({
                Time: "10:0" + n + ":00", Program: "TestTool.exe", HasProgramImage: false, ProgramImage: null, Asked: "set " + n, Result: "Done",
                IsRun: false, IsOpen: false, OpenWords: "Open", CallTimes: [], CanUndo: false
            }, o), ["OpenCommand", "UndoCommand"]);
        }
        var run = call(1, { IsRun: true, Asked: "status, 3 times", HasProgramImage: true, ProgramImage: "a\\path\\TestTool.exe, signed" });
        put(e, "AutomationActivityPage", [call(2, { CanUndo: true }), run]);
        put(e, "HasAutomationActivity", true);
        answers.OpenCommand = function (o) { put(o, "CallTimes", ["10:01:00", "10:01:01"]); put(o, "IsOpen", !o.IsOpen); put(o, "OpenWords", o.IsOpen ? "Close" : "Open"); };
        answers.UndoCommand = function (o) { put(o, "CanUndo", false); };
        var act = await B.waitFor(function () { return cardOf("Activity"); }, 3000, "Activity");
        need(all(".au-call", act).length === 2, "Activity's rows");
        B.click(button(act, "Open"), "Open");
        await B.waitFor(function () { return shown($(".au-call-times", all(".au-call", act)[1])); }, 3000, "the run's times");
        act.scrollIntoView({ block: "center" });
        stopAt("activity");
        B.click(button(act, "Undo"), "Undo");
        await B.waitFor(function () { return buttons(act, "Undo").length === 0; }, 3000, "Undo to go");
        need(called("UndoCommand").length === 1, "Undo sent " + called("UndoCommand").length);
        answers["own ExportAutomationActivity_Click"] = function () { };
        B.click(button(act, "Export\u2026"), "Export");
        need(called("ExportAutomationActivity_Click").length === 1, "Export sent nothing");
        answers["own ClearAutomationActivityCommand"] = function () { put(e, "HasAutomationActivity", false); put(e, "AutomationActivityPage", []); };
        B.click(button(act, "Clear"), "Clear");
        await B.waitFor(function () { return !cardOf("Activity"); }, 3000, "Activity to go");
        passed("Activity's rows, a run opened to its times, Undo, Export and Clear");

        // -- The connected mark --
        var mark = $("#tb-connected");
        need(!shown(mark), "the mark shows with no program");
        S.go("#/devices");
        root = M.root();
        put(root, "ConnectedMark", made("ConnectedMark", { Visible: true, GlyphText: String.fromCharCode(0xE839), CountText: "2", ToolTip: "TestTool.exe and Desk PC" }));
        await B.waitFor(function () { return shown(mark); }, 3000, "the mark");
        need(near(box(mark).height, 32) && near(box($("#tb-full")).left - box(mark).right, 8) && text($(".tb-connected-count", mark)) === "2" && mark.title === "TestTool.exe and Desk PC", "the mark's place and words");
        need(!!$("svg", mark), "the mark's glyph");
        stopAt("mark");
        B.click(mark, "the mark");
        await B.waitFor(function () { return shown($("#page-extras .au-page")); }, 3000, "Automation from the mark");
        put(root, "ConnectedMark", made("ConnectedMark", { Visible: false, GlyphText: "", CountText: "0", ToolTip: "" }));
        need(!shown(mark), "the mark stays");
        passed("the connected mark stands 8 before Full Screen, names the programs and opens Automation");
        out.ok = true;
    } catch (err) {
        if (err && err.stopped) {
            out.ok = true;
            out.notes.push("stopped at " + err.stopped);
        } else {
            out.error = String(err && err.message || err);
        }
    } finally {
        M.set = realSet;
        M.invoke = realInvoke;
    }
    return out;
})()
