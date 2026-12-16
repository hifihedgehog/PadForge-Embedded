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
        Common_On: "On",                                             // 77
        Common_Off: "Off",                                           // 78
        Common_More: "More",                                         // 79
        Home_ShowQr: "Show QR",                                      // 364
        Extras_Title: "Extras",                                      // 438
        Extras_Subtitle: "Optional features. Each one stays out of the way until you turn it on.", // 439
        Extras_Group_Play: "More Ways to Play",                      // 441
        Extras_Tile_WebController: "Use a phone or tablet as a controller.", // 445
        Extras_More_WebController: "Port, plain HTTP, access code",  // 460
        Extras_CopyAddress: "Copy Address",                          // 500
        Extras_WebController_ConnectTitle: "Connect a Phone",        // 502
        Extras_WebController_Step1: "Put the phone on the same network as this PC.", // 503
        Extras_WebController_Step2: "Scan the code with its camera.", // 504
        Extras_WebController_Step3: "Pick a controller layout.",     // 505
        Extras_WebController_Phones: "Phones",                       // 506
        Extras_WebController_NoPhones: "No phones connected.",       // 507
        Extras_WebController_PhonesHint: "A phone that connects shows here and on the Devices page, where you " +
            "assign it to a controller.",                            // 508
        Dashboard_WebControllerPort: "Web Controller Port",          // 803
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
        Dashboard_WebNewAccessCode: "New Code"                       // 1049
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
        }
    ];
    var GROUPS = [{ key: "Play", words: W.Extras_Group_Play }];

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

    // The crumb (549-555): Extras, a slash, the extra's name. ExtrasCrumb is
    // LinkButton (69, App.xaml 968-989): its words at 13 in the hot ember,
    // underlined, in the link's hover color under the pointer.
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

    // -- The Web Controller's page (537-793) --

    function webControllerPage(m, x) {
        var vm = m.vm, kit = m.kit;
        var page = S.h("section", "ex-extra-page");
        page.setAttribute("data-key", x.key);
        page.appendChild(crumb(m, W.Dashboard_WebController));

        // The head (556-575): the badge, the title and its line, then the
        // switch with its state and its reset.
        var head = S.h("div", "ex-page-head");
        var lead = S.h("div", "ex-page-lead");
        lead.appendChild(badge(m, x));
        var titles = S.h("div", "ex-page-titles");
        var h1 = S.h("h1", "ex-title", W.Dashboard_WebController);
        titles.appendChild(h1);
        titles.appendChild(S.h("div", "ex-line", W.Dashboard_WebDescription));
        lead.appendChild(titles);
        head.appendChild(lead);
        var sw = S.h("div", "ex-page-switch");
        var on = kit.switchCheck(m.src, vm, x.on, W.Dashboard_EnableWeb);
        // SwitchLook.ShowState (569, ControllerIcons.xaml 1013-1036): On or
        // Off 10 before the track, in the secondary color, and in the hot
        // ember while on.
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
        sw.appendChild(reset(m, x.on, W.Dashboard_EnableWeb));
        head.appendChild(sw);
        page.appendChild(head);

        // Connect a Phone and Phones side by side while both fit (577-691).
        var cards = S.h("div", "ex-cards");
        cards.appendChild(connectCard(m));
        cards.appendChild(phonesCard(m));
        page.appendChild(cards);

        // More (693-791): the port, and the plain HTTP address with its own
        // port, This PC Only and the access code.
        var folds = S.h("div", "fold-list ex-folds");
        var more = kit.moreRow("Extras.WebController.More", W.Common_More, W.Extras_More_WebController);
        more.classList.add("ex-more");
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

    S.page("extras", {
        build: function (root) { mount(root); }
    });
})();
