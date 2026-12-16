// Extras (Views/ExtrasPage.xaml at bb59658c8): the catalog of optional
// features, a tile for each, and each feature's own page (382-536 and
// 537-793). The page shows the catalog until a tile opens an extra, as
// PadForge's view holds the extra that shows (CurrentExtra,
// ExtrasPage.xaml.cs 74-115). Its crumb, Alt+Left, the keyboard's Back key
// and the mouse's back button go back to the catalog (40-54 and 141-160).
//
// The extras come to the page one at a time, each with its page.
// The Web Controller is the first: its tile
// (416-423) and its page (537-793). The others' tiles stay out until their
// pages come. The page binds the Dashboard view model, which the box gives
// as the live root's Engine.
(function () {
    "use strict";

    var S = window.BoxShell, Icons = window.BoxIcons, UI = window.BoxUI;

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Common_Copy: "Copy",                                         // 71
        Common_Rename: "Rename",                                     // 74
        Common_On: "On",                                             // 77
        Common_Off: "Off",                                           // 78
        Common_More: "More",                                         // 79
        Home_ShowQr: "Show QR",                                      // 364
        Extras_Title: "Extras",                                      // 438
        Extras_Subtitle: "Optional features. Each one stays out of the way until you turn it on.", // 439
        Extras_Group_Play: "More Ways to Play",                      // 441
        Extras_Group_Send: "Send It Elsewhere",                      // 442
        Extras_Tile_WebController: "Use a phone or tablet as a controller.", // 445
        Extras_Tile_RemoteLink: "Drive the virtual controllers on another PC.", // 449
        Extras_Tile_MotionServer: "Send controller motion to emulators.", // 450
        Extras_More_WebController: "Port, plain HTTP, access code",  // 460
        Extras_More_RemoteLink: "Auto-Reconnect, port, pairing identity, connect by address", // 461
        Extras_PageLine_MotionServer: "Send controller motion to emulators that read a DSU motion source.", // 467
        Extras_StatusHint_MotionServer: "In an emulator on this PC, add a motion source at 127.0.0.1 and this port.", // 470
        Extras_CopyAddress: "Copy Address",                          // 500
        Extras_WebController_ConnectTitle: "Connect a Phone",        // 502
        Extras_WebController_Step1: "Put the phone on the same network as this PC.", // 503
        Extras_WebController_Step2: "Scan the code with its camera.", // 504
        Extras_WebController_Step3: "Pick a controller layout.",     // 505
        Extras_WebController_Phones: "Phones",                       // 506
        Extras_WebController_NoPhones: "No phones connected.",       // 507
        Extras_WebController_PhonesHint: "A phone that connects shows here and on the Devices page, where you " +
            "assign it to a controller.",                            // 508
        Extras_RemoteLink_NoPaired: "No paired PCs.",                // 514
        Extras_RemoteLink_PairAnother: "Pair Another PC",            // 515
        Extras_RemoteLink_NoNearby: "No unpaired PCs nearby.",       // 516
        Extras_RemoteLink_PairHowTo: "Turn Remote Link on in PadForge on the other PC. It shows here, and you " +
            "compare a short code on both screens.",                 // 517
        Dashboard_MotionServer: "Motion Server",                     // 799
        Dashboard_DsuDescription: "DSU/CemuHook Motion Provider protocol server for gyro and accelerometer data.", // 800
        Dashboard_EnableDsu: "Enable DSU Motion Server (CemuHook Motion Provider Protocol)", // 801
        Dashboard_Port: "Port",                                      // 802
        Dashboard_WebControllerPort: "Web Controller Port",          // 803
        Dashboard_RemoteLinkPort: "Remote Link Port",                // 804
        Dashboard_MotionServerPort: "Motion Server Port",            // 805
        Dashboard_DsuFooter: "Provides gyro and accelerometer data to Cemu, Dolphin, Yuzu, etc.", // 806
        Dashboard_WebController: "Web Controller",                   // 1038
        Dashboard_WebDescription: "Use a phone or tablet as a controller. Nothing to install on the phone.", // 1039
        Dashboard_EnableWeb: "Enable Web Controller Server",         // 1040
        Dashboard_WebPlainTitle: "Plain HTTP Address",               // 1041
        Dashboard_WebPlainDescription: "A second address without HTTPS, for browsers that refuse PadForge\u2019s " +
            "certificate and for a tunnel or reverse proxy that brings its own. Phone motion needs HTTPS, so here " +
            "it works only through a tunnel or proxy that serves HTTPS.", // 1042
        Dashboard_WebPlainEnable: "Also Serve Plain HTTP",           // 1043
        Dashboard_WebPlainPort: "Plain HTTP Port",                   // 1044
        Dashboard_WebPlainLocalOnly: "This PC Only",                 // 1045
        Dashboard_WebPlainLocalOnlyHint: "For a tunnel or reverse proxy on this PC. Other devices cannot open " +
            "the plain address.",                                    // 1046
        Dashboard_WebAccessCode: "Access Code",                      // 1047
        Dashboard_WebAccessCodeHint: "The plain address opens only with this code, and the link below includes " +
            "it. A new code disconnects everyone on the plain address.", // 1048
        Dashboard_WebNewAccessCode: "New Code",                      // 1049
        Dashboard_RemoteLink: "Remote Link",                         // 1051
        Dashboard_RemoteLinkDescription: "Drive the virtual controllers on another PC. After a one-time " +
            "pairing, a trusted PC reconnects automatically.",       // 1052
        Dashboard_EnableRemoteLink: "Enable Remote Link Server",     // 1053
        Dashboard_RemoteLinkFooter: "A paired PC can drive this one\u2019s gamepad output, and unless you " +
            "limit it, its keyboard, mouse, and macros too.",        // 1054
        Dashboard_RemoteLinkConnect: "Connect by Address",           // 1055
        Dashboard_RemoteLinkConnectButton: "Pair / Connect",         // 1056
        RemoteLink_PairedPeers: "Paired PCs",                        // 1067
        RemoteLink_PairedPeersDescription: "PCs you have paired with for Remote Link. Revoke one to stop it " +
            "connecting. It would have to pair again.",              // 1068
        RemoteLink_Revoke: "Revoke",                                 // 1069
        RemoteLink_RevokeAll: "Revoke All",                          // 1070
        Macro_Name: "Name",                                          // 2603
        RemoteLink_IdentityTitle: "Pairing Identity",                // 4440
        RemoteLink_IdentityDescription: "How this PC\u2019s pairing identity is stored. Choose a portable mode " +
            "to carry your pairings on a thumb drive between machines.", // 4443
        RemoteLink_AutoReconnect: "Auto-Reconnect",                  // 4519
        Dashboard_RemoteLinkMyCode: "This PC\u2019s Code",                  // 5517
        Dashboard_RemoteLinkMyCode_Hint: "Swap codes with the other person: paste theirs into Connect by " +
            "Address, under More, while they paste yours, then you both click Pair / Connect. That opens a direct " +
            "path across the internet, no VPN needed. The code refreshes while Remote Link runs.", // 5518
        RemoteLink_AllowAssignments: "Allow Remote Assignment Changes", // 5725
        RemoteLink_AssignmentPermissionDescription: "Lets this peer assign its shared devices to this PC\u2019s " +
            "existing virtual controllers. Turning this off preserves existing assignments.", // 5728
        RemoteLink_AssignDevices: "Assign Shared Devices"            // 5731
    };

    var mounted = null, shownKey = null;
    function model() { return window.padforge && window.padforge.model; }
    function str(v) { return typeof v === "string" ? v : ""; }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }

    // An extra's glyph: Fluent's in place of PadForge's MDL2, which cannot
    // ship (shell/icons.js).
    function glyph(name, size) { return Icons.shape(window.BoxSymbols.regular[name], size); }

    // The catalog's extras the page carries, in PadForge's order, with what
    // each tile binds (416-533). Globe24 stands in for MDL2's E774.
    var EXTRAS = [
        {
            key: "WebController", group: "Play", symbol: "Globe24", title: W.Dashboard_WebController,
            line: W.Extras_Tile_WebController, switchLabel: W.Dashboard_EnableWeb, action: W.Home_ShowQr,
            on: "EnableWebController", status: "WebControllerStatus", page: webControllerPage
        },
        // Router24 stands in for MDL2's E969, a device sending.
        {
            key: "RemoteLink", group: "Send", symbol: "Router24", title: W.Dashboard_RemoteLink,
            line: W.Extras_Tile_RemoteLink, switchLabel: W.Dashboard_EnableRemoteLink,
            on: "EnableRemoteLink", status: "RemoteLinkStatus", page: remoteLinkPage
        },
        // ArrowRotateClockwise24 stands in for MDL2's E7AD, Rotate, as on the
        // Gyro card (controls/controls.js, E7AD).
        {
            key: "MotionServer", group: "Send", symbol: "ArrowRotateClockwise24", title: W.Dashboard_MotionServer,
            line: W.Extras_Tile_MotionServer, switchLabel: W.Dashboard_EnableDsu,
            on: "EnableDsuMotionServer", status: "DsuServerStatus", page: motionServerPage
        }
    ];
    var GROUPS = [{ key: "Play", words: W.Extras_Group_Play }, { key: "Send", words: W.Extras_Group_Send }];

    // -- The page --

    function mount(root) {
        var Kit = window.BoxPadKit;
        var m = { root: root, kit: Kit, src: new Kit.Source(), page: new Kit.Source(), vm: null, off: null };
        mounted = m;
        // The gutter: 36 at the sides and the foot, 26 over the title, text
        // with no size of its own at 14 (379-380).
        m.column = S.h("div", "page-column wide pad-kit ex-page");
        root.appendChild(m.column);
        // Alt+Left and the keyboard's Back key (46-54).
        m.page.listen(root, "keydown", function (e) {
            if (!shownKey) return;
            var back = (e.key === "ArrowLeft" && e.altKey && !e.ctrlKey && !e.shiftKey && !e.metaKey) || e.key === "BrowserBack";
            if (!back) return;
            e.preventDefault();
            showCatalog(m);
        });
        // The mouse's back button (154-160).
        m.page.listen(root, "mousedown", function (e) {
            if (e.button !== 3 || !shownKey) return;
            e.preventDefault();
            showCatalog(m);
        });
        var md = model();
        if (md) m.off = md.onGraph(function (r) { if (mounted === m) attach(m, r); });
    }

    // The graph's Dashboard. The page is drawn again for each graph, and
    // keeps the extra that shows.
    function attach(m, r) {
        m.src.close();
        m.src = new m.kit.Source();
        m.vm = r && r.Live && r.Live.Engine && r.Live.Engine.$id !== undefined ? r.Live.Engine : null;
        m.column.textContent = "";
        if (!m.vm) {
            m.column.appendChild(S.h("h1", "page-title ex-title", W.Extras_Title));
            return;
        }
        m.catalog = catalog(m);
        m.column.appendChild(m.catalog);
        m.pages = {};
        EXTRAS.forEach(function (x) {
            var p = x.page(m, x);
            p.hidden = true;
            m.pages[x.key] = p;
            m.column.appendChild(p);
        });
        show(m, shownKey);
        UI.upgrade(m.column);
    }

    // Show (97-115): one extra's page, or the catalog for null, and the
    // page scrolled to its top.
    function show(m, key) {
        if (key && !m.pages[key]) key = null;
        m.catalog.hidden = !!key;
        Object.keys(m.pages).forEach(function (k) { m.pages[k].hidden = k !== key; });
        shownKey = key;
        m.root.scrollTop = 0;
    }

    // ShowCatalog (86-92): back from an extra's page, the focus goes to
    // that extra's tile.
    function showCatalog(m) {
        var from = shownKey;
        show(m, null);
        var tile = from && m.catalog.querySelector('.ex-tile[data-key="' + from + '"] .ex-open');
        if (tile) tile.focus();
    }

    // Tile_OpenRequested (141-149): the extra's page, and the focus on its
    // first control.
    function open(m, key) {
        show(m, key);
        var first = m.pages[key] && m.pages[key].querySelector("button, input, select, [tabindex]");
        if (first) first.focus();
    }

    // -- The catalog (382-536) --

    function catalog(m) {
        var view = S.h("div", "ex-catalog");
        // The head (397-411): the title and the line under it, and how many
        // extras are on at its end, the number in the display face.
        var head = S.h("div", "ex-head");
        var titles = S.h("div", "ex-head-titles");
        titles.appendChild(S.h("h1", "page-title ex-title", W.Extras_Title));
        titles.appendChild(S.h("div", "ex-line ex-subtitle", W.Extras_Subtitle));
        head.appendChild(titles);
        var count = S.h("div", "ex-count");
        count.setAttribute("role", "status");
        head.appendChild(count);
        view.appendChild(head);
        function counted() {
            count.textContent = "";
            count.appendChild(document.createTextNode(str(m.vm.ExtrasOnLead)));
            count.appendChild(S.h("span", "ex-count-number", str(m.vm.ExtrasOnNumber)));
            count.appendChild(document.createTextNode(str(m.vm.ExtrasOnTail)));
            count.setAttribute("aria-label", str(m.vm.ExtrasOnSpoken));
        }
        m.src.watch(m.vm, ["ExtrasOnLead", "ExtrasOnNumber", "ExtrasOnTail", "ExtrasOnSpoken"], counted);
        counted();
        GROUPS.forEach(function (g) {
            var extras = EXTRAS.filter(function (x) { return x.group === g.key; });
            if (!extras.length) return;
            view.appendChild(S.h("h2", "ex-section-title", g.words));
            var grid = S.h("div", "ex-tiles");
            extras.forEach(function (x) { grid.appendChild(tile(m, x)); });
            view.appendChild(grid);
        });
        return view;
    }

    // ExtraTile (Controls/ExtraTile.cs, ControllerIcons.xaml 1092-1240):
    // the glyph on its square, the name, the switch at the head's end, one
    // line, and the foot: Off, or a dot and the live status (On while it
    // reports none). The face is one button under the rest that opens the
    // extra's page. Show QR stands at the foot's end while the tile is lit,
    // and opens the page too. A tile is lit while its extra is on and the
    // engine runs (Heat.IsLive, IsEngineOn, 396).
    function tile(m, x) {
        var vm = m.vm, kit = m.kit;
        var t = S.h("div", "card-border ex-tile");
        t.setAttribute("data-key", x.key);
        var face = S.h("button", "ex-open");
        face.type = "button";
        face.setAttribute("aria-label", x.title);
        face.setAttribute("aria-description", x.line);
        face.addEventListener("click", function () { open(m, x.key); });
        t.appendChild(face);
        var parts = S.h("div", "ex-parts");
        var square = S.h("div", "ex-square");
        square.appendChild(glyph(x.symbol, 19));
        parts.appendChild(square);
        parts.appendChild(S.h("div", "ex-tile-title", x.title));
        parts.appendChild(kit.switchCheck(m.src, vm, x.on, x.switchLabel));
        parts.appendChild(S.h("div", "ex-tile-line", x.line));
        var foot = S.h("div", "ex-foot");
        var dot = S.h("span", "ex-dot");
        dot.setAttribute("aria-hidden", "true");
        var word = S.h("span", "ex-state", W.Common_Off);
        var status = S.h("span", "ex-status");
        foot.appendChild(dot);
        foot.appendChild(word);
        foot.appendChild(status);
        var action = null;
        if (x.action) {
            action = S.h("button", "ui-button ex-action", x.action);
            action.type = "button";
            action.addEventListener("click", function () { open(m, x.key); });
            foot.appendChild(action);
        }
        parts.appendChild(foot);
        t.appendChild(parts);
        function update() {
            var on = vm[x.on] === true, lit = on && vm.IsEngineOn === true, words = str(vm[x.status]);
            t.classList.toggle("on", on);
            t.classList.toggle("lit", lit);
            word.textContent = on ? W.Common_On : W.Common_Off;
            var says = on && words !== "";
            word.hidden = says;
            status.hidden = !says;
            status.textContent = words;
            face.title = says ? words : "";
            if (says) face.setAttribute("aria-description", x.line + " " + words);
            else face.setAttribute("aria-description", x.line);
            if (action) action.hidden = !lit;
        }
        m.src.watch(vm, [x.on, x.status, "IsEngineOn"], update);
        update();
        return t;
    }

    // -- Parts an extra's page shares --

    // The crumb (549-555, 1362-1368 and 1627-1633): Extras, a slash, the
    // extra's name. ExtrasCrumb is LinkButton (69, App.xaml 968-989): its
    // words at 13 in the hot ember, underlined, in the link's hover color
    // under the pointer.
    function crumb(m, name) {
        var c = S.h("div", "ex-crumb");
        var back = S.h("button", "ex-link ex-crumb-link", W.Extras_Title);
        back.type = "button";
        back.addEventListener("click", function () { showCatalog(m); });
        c.appendChild(back);
        c.appendChild(S.h("span", "ex-crumb-text ex-crumb-slash", "/"));
        c.appendChild(S.h("span", "ex-crumb-text", name));
        return c;
    }

    // ExtraBadge (ExtraMarks.cs 12-45, ControllerIcons.xaml 1246-1268): the
    // glyph on the raised steel 40 square while the extra is off, and in
    // ember on the warm well while it is on.
    function badge(m, x) {
        var b = S.h("div", "ex-badge");
        b.setAttribute("aria-hidden", "true");
        b.appendChild(glyph(x.symbol, 18));
        m.src.watch(m.vm, x.on, function () { b.classList.toggle("on", m.vm[x.on] === true); });
        b.classList.toggle("on", m.vm[x.on] === true);
        return b;
    }

    // StatusFlame (ExtraMarks.cs 47-80, ControllerIcons.xaml 1273-1305): an
    // outline while the extra is off, gold while it is on and waits, ember
    // while it works.
    function statusFlame(m, onProp, liveProp) {
        var box = S.h("span", "ex-flame");
        box.setAttribute("aria-hidden", "true");
        function update() {
            var on = m.vm[onProp] === true, live = on && m.vm[liveProp] === true;
            box.textContent = "";
            box.appendChild(Icons.flame(12, live ? "lit" : on ? "cooling" : "cold", 1.2));
            box.classList.toggle("wait", on && !live);
        }
        m.src.watch(m.vm, [onProp, liveProp], update);
        update();
        return box;
    }

    // A warning line with the gold flame before it (638-642 and 761-775).
    function warnLine(text) {
        var d = S.h("div", "ex-warn");
        var f = S.h("span", "ex-flame wait");
        f.setAttribute("aria-hidden", "true");
        f.appendChild(Icons.flame(16, "cooling"));
        d.appendChild(f);
        var t = S.h("span", "ex-warn-text");
        d.appendChild(t);
        d.text = t;
        return d;
    }

    // A row of an extra's page (SettingRow, MinHeight 44) whose label is
    // the page's DzLabel, 230 wide (545-547).
    function row(m, label, tip) {
        var r = m.kit.settingRow({ minHeight: 44 });
        r.add(m.kit.rowLabel("ex-label", label, tip));
        return r;
    }

    function reset(m, prop, label) {
        return m.kit.settingReset(m.src, m.vm, "ResetSettingCommand", label, prop);
    }

    function commandReset(m, command, label) {
        return m.kit.settingReset(m.src, m.vm, command, label);
    }

    // What the page wrote and the box has not answered yet:
    // an answer to one of the page's own writes moves nothing.
    function ours(sent, v) {
        var at = sent.indexOf(v);
        if (at < 0) {
            sent.length = 0;
            return false;
        }
        sent.splice(0, at + 1);
        return true;
    }

    // A port in the page's NumberBox (ExtraPortBox, 167-170): WPF-UI's
    // NumberBox 120 wide, 1024 to 65535, written a second after the last
    // change (Delay=1000, 702 and 720), on Enter and when the focus leaves.
    function portBox(m, prop, label) {
        var box = S.h("span", "ex-number");
        box.setAttribute("data-ui", "NumberBox");
        box.setAttribute("data-min", "1024");
        box.setAttribute("data-max", "65535");
        var input = m.kit.keyboardRing(m.src, S.h("input", "text-box"));
        input.type = "text";
        input.spellcheck = false;
        input.autocomplete = "off";
        input.setAttribute("aria-label", label);
        var v = m.vm[prop];
        input.value = typeof v === "number" ? String(v) : "";
        box.appendChild(input);
        var sent = [], timer = 0;
        function shown(now) { if (box.boxNumber && typeof now === "number") box.boxNumber.set(now); }
        function write() {
            window.clearTimeout(timer);
            timer = 0;
            var value = box.boxNumber ? box.boxNumber.value : null;
            if (typeof value === "number" && isFinite(value)) {
                var whole = m.kit.roundEven(value);
                if (whole !== m.vm[prop]) {
                    sent.push(whole);
                    m.src.set(m.vm, prop, whole);
                }
            }
            m.src.settle(m.vm, prop, shown);
        }
        input.addEventListener("change", write);
        input.addEventListener("input", function () {
            window.clearTimeout(timer);
            timer = window.setTimeout(write, 1000);
        });
        m.src.watch(m.vm, prop, function (now) { if (!ours(sent, now)) shown(now); });
        box.stInput = input;
        return box;
    }

    // An extra's head (556-575, 1369-1388 and 1634-1653): the badge, the
    // title and its line, with a tooltip where PadForge gives one, then the
    // switch with its state and its reset.
    function pageHead(m, x, line, lineTip) {
        var vm = m.vm, kit = m.kit;
        var head = S.h("div", "ex-page-head");
        var lead = S.h("div", "ex-page-lead");
        lead.appendChild(badge(m, x));
        var titles = S.h("div", "ex-page-titles");
        titles.appendChild(S.h("h1", "ex-title", x.title));
        var said = S.h("div", "ex-line", line);
        if (lineTip) said.title = lineTip;
        titles.appendChild(said);
        lead.appendChild(titles);
        head.appendChild(lead);
        var sw = S.h("div", "ex-page-switch");
        var on = kit.switchCheck(m.src, vm, x.on, x.switchLabel);
        // SwitchLook.ShowState (569 and 1382, ControllerIcons.xaml
        // 1013-1036): On or Off 10 before the track, in the secondary
        // color, and in the hot ember while on.
        var state = S.h("span", "ex-sw-state");
        state.setAttribute("aria-hidden", "true");
        on.insertBefore(state, on.firstChild);
        function stateShown() {
            var lit = vm[x.on] === true;
            state.textContent = lit ? W.Common_On : W.Common_Off;
            state.classList.toggle("on", lit);
        }
        m.src.watch(vm, x.on, stateShown);
        stateShown();
        sw.appendChild(on);
        sw.appendChild(reset(m, x.on, x.switchLabel));
        head.appendChild(sw);
        return head;
    }

    // -- The Web Controller's page (537-793) --

    function webControllerPage(m, x) {
        var vm = m.vm, kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_WebController));

        // The head (556-575).
        page.appendChild(pageHead(m, x, W.Dashboard_WebDescription));

        // Connect a Phone and Phones side by side while both fit (577-691).
        var cards = S.h("div", "ex-cards");
        cards.appendChild(connectCard(m));
        cards.appendChild(phonesCard(m));
        page.appendChild(cards);

        // More (693-791): the port, and the plain HTTP address with its own
        // port, This PC Only and the access code. Each extra's More is a
        // MoreCardRow (ControllerIcons.xaml 680-737), a card of its own in
        // a FoldList, with no margin and no hairline over it.
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.WebController.More", W.Common_More, W.Extras_More_WebController);
        more.classList.add("more-card-row", "ex-more");
        moreRows(m, more.body);
        folds.appendChild(more);
        page.appendChild(folds);
        return page;
    }

    // Connect a Phone (581-646): the QR code while the server serves, three
    // numbered steps, then the address with Copy Address, or why there is
    // none, and the line on why phone motion is off when the main address
    // fell back to plain HTTP.
    function connectCard(m) {
        var vm = m.vm, kit = m.kit;
        var card = S.h("div", "card-border ex-card ex-connect");
        card.appendChild(S.h("h2", "ex-card-title", W.Extras_WebController_ConnectTitle));
        var line = S.h("div", "ex-connect-line");
        // The code, white so it scans in either theme (586-593), from the
        // box's PNG of PadForge's own bitmap (model/WebControllerQr.cs).
        var qr = S.h("div", "ex-qr");
        var img = S.h("img");
        img.alt = "";
        qr.appendChild(img);
        line.appendChild(qr);
        var side = S.h("div", "ex-connect-side");
        [W.Extras_WebController_Step1, W.Extras_WebController_Step2, W.Extras_WebController_Step3].forEach(function (s, i) {
            var step = S.h("div", "ex-step");
            step.appendChild(S.h("span", "ex-step-number", (i + 1) + "."));
            step.appendChild(S.h("span", "ex-status-text", s));
            side.appendChild(step);
        });
        var address = S.h("div", "ex-address-line");
        var url = S.h("span", "ex-address");
        address.appendChild(url);
        var copy = S.h("button", "ui-button ex-copy", W.Extras_CopyAddress);
        copy.type = "button";
        kit.commandButton(m.src, copy, vm, "CopyWebControllerUrlCommand");
        address.appendChild(copy);
        side.appendChild(address);
        var why = S.h("div", "ex-why");
        why.appendChild(statusFlame(m, "EnableWebController", "IsWebControllerRunning"));
        var whyText = S.h("span", "ex-status-text");
        whyText.setAttribute("aria-live", "polite");
        why.appendChild(whyText);
        side.appendChild(why);
        var https = warnLine();
        side.appendChild(https);
        line.appendChild(side);
        card.appendChild(line);
        function update() {
            var has = vm.HasWebControllerQr === true, png = str(vm.WebControllerQrPng);
            qr.hidden = !has;
            if (has && png && img.getAttribute("src") !== png) img.src = png;
            img.alt = str(vm.WebControllerUrl);
            address.hidden = !has;
            url.textContent = str(vm.WebControllerUrl);
            why.hidden = has;
            whyText.textContent = str(vm.WebControllerStatus);
            https.hidden = str(vm.WebControllerHttpsWarning) === "";
            https.text.textContent = str(vm.WebControllerHttpsWarning);
        }
        m.src.watch(vm, ["HasWebControllerQr", "WebControllerQrPng", "WebControllerUrl", "WebControllerStatus", "WebControllerHttpsWarning"], update);
        update();
        return card;
    }

    // Phones (647-690): each phone connected now with a lit flame and its
    // name, or the line that none is, and the hint under them.
    function phonesCard(m) {
        var vm = m.vm, kit = m.kit;
        var card = S.h("div", "card-border ex-card ex-phones");
        card.appendChild(S.h("h2", "ex-card-title", W.Extras_WebController_Phones));
        var body = S.h("div", "ex-phones-body");
        var rows = S.h("div", "ex-phone-list");
        rows.setAttribute("role", "list");
        var none = S.h("div", "ex-status-text", W.Extras_WebController_NoPhones);
        body.appendChild(rows);
        body.appendChild(none);
        body.appendChild(S.h("div", "ex-small ex-phones-hint", W.Extras_WebController_PhonesHint));
        card.appendChild(body);
        function update() {
            rows.textContent = "";
            var phones = list(vm.WebControllerPhones);
            phones.forEach(function (p) {
                var r = S.h("div", "ex-phone");
                r.setAttribute("role", "listitem");
                var f = S.h("span", "ex-flame");
                f.setAttribute("aria-hidden", "true");
                f.appendChild(Icons.flame(12, "lit"));
                r.appendChild(f);
                r.appendChild(S.h("span", "ex-phone-name", str(p.Name)));
                rows.appendChild(r);
            });
            rows.hidden = phones.length === 0;
            none.hidden = phones.length !== 0;
        }
        m.src.watch(vm, "WebControllerPhones", update);
        update();
        return card;
    }

    // Under More (698-789).
    function moreRows(m, into) {
        var vm = m.vm, kit = m.kit;
        // The port (699-705).
        var port = row(m, W.Dashboard_WebControllerPort);
        port.add(portBox(m, "WebControllerPort", W.Dashboard_WebControllerPort),
            commandReset(m, "ResetWebPortCommand", W.Dashboard_WebControllerPort));
        into.appendChild(port);
        // Also Serve Plain HTTP (708-716).
        var plain = row(m, W.Dashboard_WebPlainEnable, W.Dashboard_WebPlainDescription);
        plain.add(kit.switchCheck(m.src, vm, "EnableWebControllerPlainHttp", W.Dashboard_WebPlainEnable, W.Dashboard_WebPlainDescription),
            reset(m, "EnableWebControllerPlainHttp", W.Dashboard_WebPlainEnable));
        into.appendChild(plain);
        // Plain HTTP Port (717-723).
        var plainPort = row(m, W.Dashboard_WebPlainPort);
        plainPort.add(portBox(m, "WebControllerPlainHttpPort", W.Dashboard_WebPlainPort),
            commandReset(m, "ResetWebPlainPortCommand", W.Dashboard_WebPlainPort));
        into.appendChild(plainPort);
        // This PC Only (724-732).
        var local = row(m, W.Dashboard_WebPlainLocalOnly, W.Dashboard_WebPlainLocalOnlyHint);
        local.add(kit.switchCheck(m.src, vm, "WebControllerPlainHttpLocalOnly", W.Dashboard_WebPlainLocalOnly, W.Dashboard_WebPlainLocalOnlyHint),
            reset(m, "WebControllerPlainHttpLocalOnly", W.Dashboard_WebPlainLocalOnly));
        into.appendChild(local);
        // The access code, read only, and New Code (735-746).
        var code = row(m, W.Dashboard_WebAccessCode, W.Dashboard_WebAccessCodeHint);
        var field = S.h("input", "text-box ex-field");
        field.type = "text";
        field.readOnly = true;
        field.title = W.Dashboard_WebAccessCodeHint;
        field.setAttribute("aria-label", W.Dashboard_WebAccessCode);
        var renew = S.h("button", "ui-button ex-renew", W.Dashboard_WebNewAccessCode);
        renew.type = "button";
        renew.title = W.Dashboard_WebAccessCodeHint;
        kit.commandButton(m.src, renew, vm, "NewWebAccessCodeCommand");
        code.add(field, renew);
        into.appendChild(code);
        function codeShown() { field.value = str(vm.WebControllerAccessCode); }
        m.src.watch(vm, "WebControllerAccessCode", codeShown);
        codeShown();
        // The plain address while the server runs with it asked for: the
        // address and Copy Address while it serves, why while it does not,
        // and its code on the network (747-788).
        var plainPart = S.h("div", "ex-plain");
        var addr = row(m, W.Dashboard_WebPlainTitle);
        var slot = S.h("div", "ex-plain-slot");
        slot.setAttribute("data-fills", "");
        var served = S.h("div", "ex-address-line");
        var plainUrl = S.h("span", "ex-address");
        served.appendChild(plainUrl);
        var copyPlain = S.h("button", "ui-button ex-copy", W.Extras_CopyAddress);
        copyPlain.type = "button";
        kit.commandButton(m.src, copyPlain, vm, "CopyWebControllerPlainUrlCommand");
        served.appendChild(copyPlain);
        slot.appendChild(served);
        var plainWhy = warnLine();
        plainWhy.text.setAttribute("aria-live", "polite");
        slot.appendChild(plainWhy);
        addr.add(slot);
        plainPart.appendChild(addr);
        var plainQr = S.h("div", "ex-qr ex-plain-qr");
        var plainImg = S.h("img");
        plainImg.alt = "";
        plainQr.appendChild(plainImg);
        plainPart.appendChild(plainQr);
        into.appendChild(plainPart);
        function plainShown() {
            var status = str(vm.WebControllerPlainStatus), u = str(vm.WebControllerPlainUrl);
            plainPart.hidden = status === "";
            served.hidden = u === "";
            plainUrl.textContent = u;
            plainWhy.hidden = vm.WebControllerPlainUrl !== null && vm.WebControllerPlainUrl !== undefined;
            plainWhy.text.textContent = status;
            var has = vm.HasWebControllerPlainQr === true, png = str(vm.WebControllerPlainQrPng);
            plainQr.hidden = !has;
            if (has && png && plainImg.getAttribute("src") !== png) plainImg.src = png;
            plainImg.alt = u;
        }
        m.src.watch(vm, ["WebControllerPlainStatus", "WebControllerPlainUrl", "HasWebControllerPlainQr", "WebControllerPlainQrPng"], plainShown);
        plainShown();
    }

    // -- Remote Link's page (1357-1622) --
    // Remote Link's model is the Settings view model (DashboardViewModel.cs
    // 1473), which the page has as the main view model's Settings.

    function remoteLinkPage(m, x) {
        var vm = m.vm, kit = m.kit, rl = model().root().Main.Settings;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_RemoteLink));
        page.appendChild(pageHead(m, x, W.Dashboard_RemoteLinkDescription));

        // Serving or not, and why not (1394-1405): ExtraStatusCard with the
        // flame 14 before the status.
        var status = S.h("div", "card-border ex-status-card");
        status.appendChild(statusFlame(m, "EnableRemoteLink", "IsRemoteLinkRunning"));
        var words = S.h("span", "ex-status-text");
        words.setAttribute("aria-live", "polite");
        status.appendChild(words);
        page.appendChild(status);
        function statusShown() { words.textContent = str(vm.RemoteLinkStatus); }
        m.src.watch(vm, "RemoteLinkStatus", statusShown);
        statusShown();

        page.appendChild(pairedCard(m, rl));
        page.appendChild(pairCard(m, rl));

        // More (1569-1618).
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.RemoteLink.More", W.Common_More, W.Extras_More_RemoteLink);
        more.classList.add("more-card-row", "ex-more");
        remoteMore(m, rl, more.body);
        folds.appendChild(more);
        page.appendChild(folds);
        // ExtraNote under it (1620).
        page.appendChild(S.h("div", "ex-small ex-note", W.Dashboard_RemoteLinkFooter));
        return page;
    }

    // Paired PCs (1409-1521): the title with Revoke All at its end while a
    // PC is paired, the line that none is, and a PC to a line under a
    // hairline but the first.
    function pairedCard(m, rl) {
        var kit = m.kit;
        var card = S.h("div", "card-border ex-card ex-paired");
        var head = S.h("div", "ex-card-head");
        var title = S.h("h2", "ex-card-title", W.RemoteLink_PairedPeers);
        title.title = W.RemoteLink_PairedPeersDescription;
        head.appendChild(title);
        var all = S.h("button", "ui-button quiet-reset reset-all", W.RemoteLink_RevokeAll);
        all.type = "button";
        kit.commandButton(m.src, all, rl, "RevokeAllPeersCommand");
        head.appendChild(all);
        card.appendChild(head);
        var none = S.h("div", "ex-status-text ex-none", W.Extras_RemoteLink_NoPaired);
        card.appendChild(none);
        var rows = S.h("div", "ex-peers");
        card.appendChild(rows);
        function update() {
            rows.textContent = "";
            var peers = list(rl.TrustedPeers);
            peers.forEach(function (p, i) { rows.appendChild(pairedRow(m, p, i === 0)); });
            all.hidden = peers.length === 0;
            none.hidden = peers.length !== 0;
            rows.hidden = peers.length === 0;
            UI.upgrade(rows);
        }
        m.src.watch(rl, "TrustedPeers", update);
        update();
        return card;
    }

    // A paired PC (1455-1517): its flame, lit while it is connected, its name
    // typed over in place with its reset and its state under it, then
    // Pair / Connect while it can connect, Assign Shared Devices while it is
    // online, Rename and Revoke, and its switch for assignment changes.
    function pairedRow(m, p, first) {
        var kit = m.kit;
        var row = S.h("div", "ex-peer" + (first ? "" : " ex-rule"));
        var line = S.h("div", "ex-peer-line");
        var flame = S.h("span", "ex-flame");
        flame.setAttribute("aria-hidden", "true");
        line.appendChild(flame);
        var who = S.h("div", "ex-peer-who");
        var nameLine = S.h("div", "ex-peer-name-line");
        var name = S.h("input", "text-box ex-peer-name");
        name.type = "text";
        name.maxLength = 40;
        name.setAttribute("aria-label", W.Macro_Name);
        nameLine.appendChild(name);
        nameLine.appendChild(kit.settingReset(m.src, p, "ResetSettingCommand", W.Macro_Name, "Name"));
        who.appendChild(nameLine);
        var state = S.h("div", "ex-peer-state");
        who.appendChild(state);
        line.appendChild(who);
        function button(cls, words, command) {
            var b = S.h("button", cls, words);
            b.type = "button";
            if (command) kit.commandButton(m.src, b, p, command);
            line.appendChild(b);
            return b;
        }
        var connect = button("ui-button ember-primary ex-peer-button", W.Dashboard_RemoteLinkConnectButton, "ConnectCommand");
        var assign = button("ui-button ex-peer-button", W.RemoteLink_AssignDevices, "AssignmentsCommand");
        // Rename puts the focus in the name with its text picked
        // (PeerRename_Click, ExtrasPage.xaml.cs 201-206).
        var rename = button("ui-button quiet ex-peer-button", W.Common_Rename);
        rename.addEventListener("click", function () { name.focus(); name.select(); });
        button("ui-button quiet ex-peer-button", W.RemoteLink_Revoke, "RevokeCommand");
        row.appendChild(line);
        var allow = m.kit.settingRow({ minHeight: 44 });
        allow.add(kit.rowLabel("ex-label", W.RemoteLink_AllowAssignments, W.RemoteLink_AssignmentPermissionDescription),
            kit.switchCheck(m.src, p, "AllowRemoteAssignments", W.RemoteLink_AllowAssignments, W.RemoteLink_AssignmentPermissionDescription),
            kit.settingReset(m.src, p, "ResetSettingCommand", W.RemoteLink_AllowAssignments, "AllowRemoteAssignments"));
        row.appendChild(allow);
        // The name is written when the focus leaves and on Enter, and Escape
        // brings back the PC's own (PeerName_KeyDown, ExtrasPage.xaml.cs
        // 623-636).
        function nameShown() { if (document.activeElement !== name) name.value = str(p.Name); }
        function commit() { if (name.value !== str(p.Name)) m.src.set(p, "Name", name.value); }
        name.addEventListener("blur", commit);
        name.addEventListener("keydown", function (e) {
            if (e.key === "Enter") { commit(); e.preventDefault(); }
            else if (e.key === "Escape") { name.value = str(p.Name); e.preventDefault(); e.stopPropagation(); }
        });
        function update() {
            var on = p.IsOnline === true;
            flame.textContent = "";
            flame.appendChild(Icons.flame(12, on ? "lit" : "cold", 1.2));
            state.textContent = str(p.StateText);
            who.title = str(p.HostName) + (p.FingerprintDisplay ? "  " + str(p.FingerprintDisplay) : "");
            connect.hidden = p.CanConnect !== true;
            assign.hidden = !on;
            nameShown();
        }
        m.src.watch(p, ["IsOnline", "StateText", "HostName", "FingerprintDisplay", "CanConnect", "Name"], update);
        update();
        return row;
    }

    // Pair Another PC (1526-1567): the PCs nearby to pair with, each its
    // name over its address with its button, the line that none is, how
    // to pair, this PC's code with Copy while it has one, and the network's
    // warning.
    function pairCard(m, rl) {
        var vm = m.vm, kit = m.kit;
        var card = S.h("div", "card-border ex-card ex-pair");
        card.appendChild(S.h("h2", "ex-card-title ex-pair-title", W.Extras_RemoteLink_PairAnother));
        var near = S.h("div", "ex-nearby");
        card.appendChild(near);
        var none = S.h("div", "ex-status-text ex-none", W.Extras_RemoteLink_NoNearby);
        card.appendChild(none);
        card.appendChild(S.h("div", "ex-small ex-howto", W.Extras_RemoteLink_PairHowTo));
        var code = m.kit.settingRow({ minHeight: 44 });
        var codeText = S.h("span", "ex-address ex-code");
        var copy = S.h("button", "ui-button ex-copy", W.Common_Copy);
        copy.type = "button";
        copy.title = W.Dashboard_RemoteLinkMyCode_Hint;
        kit.commandButton(m.src, copy, vm, "CopyRemoteLinkCodeCommand");
        var slot = S.h("div", "ex-address-line ex-code-line");
        slot.setAttribute("data-fills", "");
        slot.appendChild(codeText);
        slot.appendChild(copy);
        code.add(kit.rowLabel("ex-label", W.Dashboard_RemoteLinkMyCode, W.Dashboard_RemoteLinkMyCode_Hint), slot);
        card.appendChild(code);
        var nat = warnLine();
        card.appendChild(nat);
        function nearShown() {
            near.textContent = "";
            list(rl.NearbyUnpaired).forEach(function (n) {
                var r = S.h("div", "ex-near");
                var who = S.h("div", "ex-near-who");
                who.appendChild(S.h("div", "ex-near-name", str(n.DisplayName)));
                who.appendChild(S.h("div", "ex-near-host", str(n.HostPort)));
                r.appendChild(who);
                var b = S.h("button", "ui-button ex-near-button", str(n.ButtonLabel));
                b.type = "button";
                kit.commandButton(m.src, b, n, "PairCommand");
                if (n.CanPair !== true) b.setEnabled(false);
                r.appendChild(b);
                near.appendChild(r);
            });
            var has = rl.HasNearbyUnpaired === true;
            near.hidden = !has;
            none.hidden = has;
        }
        m.src.watch(rl, ["NearbyUnpaired", "HasNearbyUnpaired"], nearShown);
        nearShown();
        function codeShown() {
            code.hidden = vm.HasRemoteLinkMyCode !== true;
            codeText.textContent = str(vm.RemoteLinkMyCode);
            nat.hidden = str(vm.RemoteLinkNatWarning) === "";
            nat.text.textContent = str(vm.RemoteLinkNatWarning);
        }
        m.src.watch(vm, ["HasRemoteLinkMyCode", "RemoteLinkMyCode", "RemoteLinkNatWarning"], codeShown);
        codeShown();
        return card;
    }

    // Under More (1574-1616): Auto-Reconnect, the port, the pairing
    // identity with its hint under it, and connect by address. PadForge's
    // address box shows an example address as its placeholder (1609), which
    // the page leaves out: no address but the box's own is written into
    // this repository.
    function remoteMore(m, rl, into) {
        var vm = m.vm, kit = m.kit;
        var auto = row(m, W.RemoteLink_AutoReconnect);
        auto.add(kit.switchCheck(m.src, vm, "AutoReconnect", W.RemoteLink_AutoReconnect),
            reset(m, "AutoReconnect", W.RemoteLink_AutoReconnect));
        into.appendChild(auto);
        var port = row(m, W.Dashboard_RemoteLinkPort);
        var box = portBox(m, "RemoteLinkPort", W.Dashboard_RemoteLinkPort);
        box.classList.add("ex-narrow");
        port.add(box, commandReset(m, "ResetRemoteLinkPortCommand", W.Dashboard_RemoteLinkPort));
        into.appendChild(port);
        var ident = row(m, W.RemoteLink_IdentityTitle, W.RemoteLink_IdentityDescription);
        var modes = list(rl.IdentityProtectionModes).map(function (o, i) { return { text: str(o.Display), value: i }; });
        var combo = kit.comboBox(m.src, rl, "IdentityProtectionModeIndex", modes,
            { minWidth: 260, label: W.RemoteLink_IdentityTitle, byIndex: true });
        combo.title = W.RemoteLink_IdentityDescription;
        ident.add(combo, kit.settingReset(m.src, rl, "ResetSettingCommand", W.RemoteLink_IdentityTitle, "IdentityProtectionModeIndex"));
        into.appendChild(ident);
        var hint = S.h("div", "ex-small ex-row-note");
        into.appendChild(hint);
        function hintShown() { hint.textContent = str(rl.IdentityProtectionHint); }
        m.src.watch(rl, "IdentityProtectionHint", hintShown);
        hintShown();
        var connect = row(m, W.Dashboard_RemoteLinkConnect);
        var slot = S.h("div", "ex-address-line ex-connect-host");
        slot.setAttribute("data-fills", "");
        var host = S.h("input", "text-box ex-field ex-host");
        host.type = "text";
        host.spellcheck = false;
        host.setAttribute("aria-label", W.Dashboard_RemoteLinkConnect);
        host.addEventListener("input", function () { m.src.set(vm, "RemoteLinkConnectHost", host.value); });
        slot.appendChild(host);
        var go = S.h("button", "ui-button ex-go", W.Dashboard_RemoteLinkConnectButton);
        go.type = "button";
        kit.commandButton(m.src, go, vm, "ConnectToPeerCommand");
        slot.appendChild(go);
        connect.add(slot);
        into.appendChild(connect);
        function hostShown() { if (document.activeElement !== host) host.value = str(vm.RemoteLinkConnectHost); }
        m.src.watch(vm, "RemoteLinkConnectHost", hostShown);
        hostShown();
    }

    // -- Motion Server's page (1623-1690) --

    function motionServerPage(m, x) {
        var vm = m.vm, kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_MotionServer));
        page.appendChild(pageHead(m, x, W.Extras_PageLine_MotionServer, W.Dashboard_DsuDescription));

        // Serving or not (1655-1671): ExtraStatusCard with the flame 14
        // before the status and 1 down at their top, and the hint 2 under
        // the status, with its tooltip.
        var status = S.h("div", "card-border ex-status-card ex-status-top");
        status.appendChild(statusFlame(m, "EnableDsuMotionServer", "IsDsuServerRunning"));
        var stack = S.h("div", "ex-status-stack");
        var words = S.h("div", "ex-status-text");
        words.setAttribute("aria-live", "polite");
        stack.appendChild(words);
        var hint = S.h("div", "ex-small ex-status-hint", W.Extras_StatusHint_MotionServer);
        hint.title = W.Dashboard_DsuFooter;
        stack.appendChild(hint);
        status.appendChild(stack);
        page.appendChild(status);
        function statusShown() { words.textContent = str(vm.DsuServerStatus); }
        m.src.watch(vm, "DsuServerStatus", statusShown);
        statusShown();

        // More (1673-1688): the port, in ExtraPortBox at its own 96.
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.MotionServer.More", W.Common_More, W.Dashboard_Port);
        more.classList.add("more-card-row", "ex-more");
        var port = row(m, W.Dashboard_MotionServerPort);
        var box = portBox(m, "DsuMotionServerPort", W.Dashboard_MotionServerPort);
        box.classList.add("ex-port");
        port.add(box, commandReset(m, "ResetDsuPortCommand", W.Dashboard_MotionServerPort));
        more.body.appendChild(port);
        folds.appendChild(more);
        page.appendChild(folds);
        return page;
    }

    S.page("extras", {
        build: function (root) { mount(root); }
    });
})();
