// The page's shell: PadForge's window (bb59658c8) around the pages,
// from PadForge.App/MainWindow.xaml, MainWindow.xaml.cs and
// Resources/Shell.xaml. It draws the title bar's Search, the pane with its
// pages, a pill for each controller, Add Controller and the engine's block,
// all from PadForge's own view models, which the box sends over the socket
// (/ws) to the model (data/model.js, model/PageRoot.cs). The page tells the
// box which page shows through NavigateToTag, as PadForge's sidebar does.
// Its global is BoxShell. Each page registers itself from its own file
// under pages/ with BoxShell.page(name, page), and the address's hash
// picks the page that shows. The access code came with the address once,
// and the cookie it set carries it from then on.
(function (global) {
    "use strict";

    var UI = global.BoxUI;
    var Icons = global.BoxIcons;
    var Shell = {};

    function $(id) { return document.getElementById(id); }

    function h(tag, cls, text) {
        var e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }

    // A Hyperlink inside a line of text (HomePage.xaml's four, and the notes
    // of ExtrasPage.xaml): its words are the line's, so they break where the
    // line breaks and stand among its other words by the line's direction. A
    // browser lays a button out as a box of its own whatever its display, so
    // this is an anchor with no address. A click follows it, and of the keys
    // Enter alone (WPF's Hyperlink.OnKeyDown).
    function inlineLink(cls, words, follow) {
        var a = h("a", cls, words);
        a.setAttribute("role", "link");
        a.tabIndex = 0;
        a.addEventListener("click", follow);
        a.addEventListener("keydown", function (e) {
            if (e.key !== "Enter") return;
            e.preventDefault();
            follow(e);
        });
        return a;
    }

    Shell.$ = $;
    Shell.h = h;
    Shell.inlineLink = inlineLink;

    // An address may name the extra to open: the page of a PC's screen leads
    // to Remote Play's when it cannot tell which PC is meant
    // (model/PageServer.cs).
    var extra = /[?&]extra=(\w+)/.exec(location.search);
    if (extra) Shell.extrasOpenKey = extra[1];

    // The box set its cookie when the page loaded with ?code=, so the code
    // leaves the address bar. The hash stays.
    if (/[?&](code|extra)=/.test(location.search)) history.replaceState(null, "", "/" + location.hash);

    // The page's own name for itself, made as it loads. Its socket's address
    // carries it, and so does its request for a new access code, which
    // closes every socket but this page's (model/PageServer.cs, NewCode).
    Shell.ownName = Array.prototype.map.call(window.crypto.getRandomValues(new Uint8Array(16)), function (b) {
        return (b + 256).toString(16).slice(1);
    }).join("");

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = Shell.words = BoxWords({
        Common_Enabled: "Enabled",                     // 75
        Common_Disabled: "Disabled",                   // 76
        Common_Idle: "Idle",                           // 99
        Common_Offline: "Offline",                     // 101
        Common_Close: "Close",                         // 4674
        Common_Paste: "Paste",                         // 72
        Status_PasteFailed_Format: "Failed to paste: {0}", // 267
        Extras_Automation_NotSaved: "PadForge could not save the file.", // 674
        Settings_ThemeAddUnreadable: "PadForge can\u2019t read that file.", // 1117
        Review_Title: "Read Your Recording",           // 1373
        Review_Lead: "Read what you will share. Turn off a part to leave it out, then save. Nothing leaves this PC unless you post it.", // 1388
        Review_Empty: "Nothing of this part happened while it recorded.", // 1402
        Review_Delete: "Delete",                       // 1403
        Review_CopySummary: "Copy Summary",            // 1404
        Review_Save: "Save\u2026",                     // 1406
        Review_SaveAndPost: "Save and Post",           // 1407
        Review_SaveAndPost_Line: "Save and Post saves the zip, copies the summary, shows the file in Explorer and opens PadForge\u2019s page where reports go. Paste the summary there and drop the file on it.", // 1408, which the box words its own way
        ControllerType_Xbox: "Xbox",                   // 130-136
        ControllerType_PlayStation: "PlayStation",
        ControllerType_Nintendo: "Nintendo",
        ControllerType_Extended: "Extended",
        ControllerType_KeyboardMouse: "Keyboard + Mouse",
        ControllerType_MIDI: "MIDI",
        ControllerType_VR: "VR",
        Main_AddController: "Add Controller",          // 142
        AddController_Title: "Add a Controller",       // 143
        AddController_Subtitle: "Pick what games should see. The controller is added as soon as you click.", // 144
        AddController_DrivenBy: "Driven By",           // 145
        AddController_Common: "Common",                // 148
        AddController_MoreOutputs: "More Outputs",     // 149
        AddController_Foot: "To change the type later, click the type chip on the controller. It takes one click.", // 157
        Search_Placeholder: "Search settings, devices and profiles", // 163, MainWindow.xaml 100 and 108, SearchPanel.xaml 107 and 124
        Main_ProfileLabel: "Profile",                  // 162
        Main_FullScreen: "Full Screen",                // 180
        Profiles_ActiveProfile: "Active profile:",     // 3576
        Search_Title: "Search",                        // 164
        Search_Results: "Results",                     // 165
        Search_Key_Up: "Up",                           // 166
        Search_Key_Down: "Down",                       // 167
        Search_Hint_Move_Format: "{0} {1} to move",    // 168
        Search_Hint_Open_Format: "{0} to open",        // 169
        Search_Hint_Anywhere_Format: "{0} from anywhere", // 170
        Search_Group_Pages: "Pages",                   // 171
        Main_DeleteVC: "Delete virtual controller",    // 179
        Main_EngineStopped: "Engine stopped",          // 186
        Main_AwaitingDevices: "Awaiting devices",      // 187
        Main_VcFailed: "Virtual controller failed",    // 188
        Main_Active: "Forging",                        // 189
        Main_Initializing: "Initializing",             // 190
        Home_Title: "Home",                            // 332
        Home_Controllers: "Controllers",               // SearchService.cs 568
        Dashboard_Slot: "Slot",                        // 386
        Extras_Title: "Extras",                        // 438
        Dashboard_NoDevice: "No device",               // 1085
        Settings_Title: "Settings",                    // 1088
        About_Title: "About",                          // 1429
        Devices_Title: "Devices",                      // 1754
        Profiles_Title: "Profiles",                    // 3559
        Dashboard_PollingHz_Format: "{0:F0} Hz",       // 3665
        Dashboard_PollingDash: "\u2013",               // 3666
        Key_Enter: "Enter",                            // 3904
        Key_Escape: "Esc",                             // 3910
        Key_Control: "Ctrl"                            // MainWindow.xaml.cs 6132
    });

    // A controller's type by the box's word for it, in the interface's
    // language (MainWindow.xaml.cs 4399-4405).
    var TYPE_NAMES = { xbox: W.ControllerType_Xbox, playstation: W.ControllerType_PlayStation,
        nintendo: W.ControllerType_Nintendo, extended: W.ControllerType_Extended,
        keyboardmouse: W.ControllerType_KeyboardMouse, midi: W.ControllerType_MIDI, vr: W.ControllerType_VR };

    function format(f) {
        var args = arguments;
        return f.replace(/\{(\d+)\}/g, function (m, i) { return args[+i + 1]; });
    }
    Shell.format = format;

    // Events: "link" when the socket opens or closes and once more when it has
    // stayed closed (Shell.offline), and "slots" after the pane is drawn again
    // for a change of the controllers, the engine or the root. on() returns
    // the function that stops the calls.

    var handlers = {};
    Shell.on = function (name, fn) {
        (handlers[name] = handlers[name] || []).push(fn);
        return function () {
            var list = handlers[name] || [];
            var at = list.indexOf(fn);
            if (at >= 0) list.splice(at, 1);
        };
    };
    function emit(name, data) {
        (handlers[name] || []).slice().forEach(function (fn) {
            try { fn(data); } catch (e) { if (global.console) console.error(e); }
        });
    }

    // The box's state

    Shell.link = false;    // the socket is open
    Shell.offline = false; // it has been closed for longer than a short break

    // PadForge's state comes over the same socket. The box's graph and
    // change messages go to the model (data/model.js), and the model's set
    // and invoke messages go out on the socket while it is open.
    var Model = global.padforge && global.padforge.model;

    // The box sends a page nothing while it is hidden: behind another tab,
    // minimized, or on a phone that is off (model/CoreHost.cs, PageHidden).
    // It takes a page that connects for a shown one. The page says it on each
    // change, and as it gains the focus or comes back whole, since a browser
    // can wake a page without a word that it shows. Shown again, the page gets
    // everything it missed.
    var hiddenTold = false;
    function tellHidden() {
        var hidden = document.visibilityState !== "visible";
        if (hidden !== hiddenTold && invoke(rootOf(), "PageHidden", hidden)) hiddenTold = hidden;
    }

    // The page's root (model/PageRoot.cs), or null before the box sends it.
    function rootOf() { return Model && Model.root ? Model.root() || null : null; }
    Shell.root = rootOf;

    // Runs a call or command of the box's on obj while the socket is open.
    // Returns whether it went.
    function invoke(obj, name, arg) {
        return !!obj && Shell.link && !!Model && Model.invoke(obj, name, arg);
    }
    Shell.invoke = invoke;

    // The sidebar's controllers: MainViewModel.NavControllerItems, the
    // created slots in the sidebar's order (MainViewModel.cs 267-395).
    function navItems() {
        var r = rootOf();
        return (r && r.Main && r.Main.NavControllerItems) || [];
    }
    Shell.navItems = navItems;
    Shell.navItemOf = function (padIndex) {
        return navItems().filter(function (n) { return n.PadIndex === padIndex; })[0] || null;
    };
    // A slot's PadViewModel, which the root's Pads holds for each controller
    // the sidebar lists.
    Shell.padOf = function (padIndex) {
        var r = rootOf();
        return ((r && r.Pads) || []).filter(function (p) { return p.PadIndex === padIndex; })[0] || null;
    };

    function listOf(v) { return Array.isArray(v) ? v : []; }

    // The 2D view's colorway (EnsureModel, ControllerModel2DView.xaml.cs
    // 199-226): the set Controller2DColorways gives the art folder, which
    // the box sends as Colorways2D, and in it the colorway the pad's store
    // names for the set's family, or the set's first. Null for a folder
    // with no set.
    function colorwaySetOf(folder) {
        var root = rootOf();
        var folders = root && root.Colorways2D ? listOf(root.Colorways2D.Folders) : [];
        for (var i = 0; i < folders.length; i++) {
            var f = folders[i];
            if (f && f.Folder === folder && listOf(f.Set).length) return { family: f.FamilyKey, set: listOf(f.Set) };
        }
        return null;
    }

    // The id of the 2D art that shows a pad's colorway (DrawnId,
    // ColorwayChoices.cs). The blue of 2016 and the red of 2017 stand in the
    // art of the Xbox One controller under the ids of two later colors, and
    // the 3D view has both under ids of their own.
    function drawnId(folder, id) {
        if (folder !== "XBOXONE") return id;
        return id === "Blue" ? "ShockBlue" : id === "Red" ? "PulseRed" : id;
    }
    Shell.drawnId = drawnId;

    function colorwayOf(pad, folder) {
        var cs = colorwaySetOf(folder);
        if (!cs) return null;
        var chosen = drawnId(folder, window.BoxModel3D ? window.BoxModel3D.modelAppearanceIn(pad.Model3DAppearances, cs.family) : null);
        for (var i = 0; i < cs.set.length; i++) {
            if (cs.set[i] && cs.set[i].Id === chosen) return cs.set[i];
        }
        return cs.set[0];
    }

    // BuildCanvas (352-368): the colorway's base render in place of the
    // layout's, and each sprite it recolors in place of the layout's own
    // (Resolve). The layout's art is 2DModels/{folder}/{file}, as
    // ServeLayoutApi names it (WebControllerServer.cs 2580).
    function withColorway(layout, folder, colorway) {
        var swaps = {}, prefix = "2DModels/" + folder + "/";
        listOf(colorway.Overrides).forEach(function (p) {
            if (Array.isArray(p) && p.length === 2) swaps[p[0]] = p[1];
        });
        var out = {};
        Object.keys(layout).forEach(function (k) { out[k] = layout[k]; });
        out.basePath = prefix + colorway.BaseFile;
        out.overlays = listOf(layout.overlays).map(function (ov) {
            var image = ov && typeof ov.image === "string" ? ov.image : "";
            if (image.indexOf(prefix) !== 0) return ov;
            var file = image.slice(prefix.length);
            if (!Object.prototype.hasOwnProperty.call(swaps, file)) return ov;
            var copy = {};
            Object.keys(ov).forEach(function (k) { copy[k] = ov[k]; });
            copy.image = prefix + swaps[file];
            return copy;
        });
        return out;
    }

    Shell.colorwayOf = colorwayOf;
    Shell.withColorway = withColorway;

    // The page's name for a type, from a NavControllerItem's IconKey
    // (MainWindow.xaml.cs 4191-4197) or a VirtualControllerType's name. An
    // icon key the sidebar does not know draws Xbox, as there (4392-4398).
    var TYPE_OF = {
        XboxControllerIcon: "xbox", DS4ControllerIcon: "playstation", NintendoControllerIcon: "nintendo",
        ExtendedControllerIcon: "extended", MidiControllerIcon: "midi",
        KeyboardMouseControllerIcon: "keyboardmouse", VrControllerIcon: "vr",
        Xbox: "xbox", PlayStation: "playstation", Nintendo: "nintendo", Extended: "extended", Midi: "midi",
        KeyboardMouse: "keyboardmouse", Vr: "vr"
    };
    function typeOf(key) { return TYPE_OF[key] || "xbox"; }
    Shell.typeOf = typeOf;

    // A controller's state on its pill (UpdateControllerNavItemContent,
    // MainWindow.xaml.cs 4176-4288): the flame's heat by ComputeFlameHeat
    // (4095-4113), and the power toggle's tooltip by its own chain
    // (4232-4288), which also stops the flame's flash for a disabled or
    // empty slot. Both read the NavControllerItem and the MainViewModel.
    function pillOf(item) {
        var r = rootOf(), main = (r && r.Main) || {};
        var lit, cooling;
        if (!item.IsEnabled) { lit = false; cooling = false; }
        else if (item.IsInitializing) { lit = true; cooling = false; }
        else if (item.MappedDeviceCount === 0) { lit = false; cooling = false; }
        else if (!main.IsEngineRunning) { lit = false; cooling = true; }
        else if (!item.IsVirtualControllerConnected) { lit = false; cooling = true; }
        else if (!main.HasActiveSlots) { lit = false; cooling = true; }
        else { lit = true; cooling = false; }
        var making = !!item.IsInitializing, tip;
        if (!item.IsEnabled) { tip = W.Common_Disabled; making = false; }
        else if (making) tip = W.Main_Initializing;
        else if (item.MappedDeviceCount === 0) { tip = W.Dashboard_NoDevice; making = false; }
        else if (!main.IsEngineRunning) tip = W.Main_EngineStopped;
        else if (item.IsCreateFailed) tip = W.Main_VcFailed;
        else if (!item.IsVirtualControllerConnected) tip = W.Main_AwaitingDevices;
        else if (!main.HasActiveSlots) tip = W.Common_Idle;
        else tip = W.Main_Active;
        return { type: typeOf(item.IconKey), lit: lit, cooling: cooling, making: making, tip: tip };
    }

    // The socket

    // A page connects again about 2 s after a short break. Its pages draw
    // the loss (Shell.offline) only once it has lasted longer, so that Home's
    // buttons do not go and come with each break.
    var BREAK_MS = 4000, offlineTimer = null;
    function setLink(up) {
        Shell.link = up;
        if (up) {
            clearTimeout(offlineTimer);
            offlineTimer = null;
            Shell.offline = false;
        } else if (!Shell.offline && !offlineTimer) {
            offlineTimer = setTimeout(function () {
                offlineTimer = null;
                Shell.offline = true;
                schedule();
                emit("link", false);
            }, BREAK_MS);
        }
        schedule();
        emit("link", up);
    }

    // A socket the box refuses closes with no reason the page can read, so
    // the page asks for its own page again before it opens one, which the
    // box answers with 401 when it refuses, and else with its build. On 401
    // the page loads again. Its address holds no code by then, so the box
    // answers with its own page that asks for the code. A box that does not
    // answer is asked again in 2 s. The question itself gets 10 s, since it
    // can go out on a connection the box has lost, which nobody would answer
    // for minutes.
    function reconnect() {
        var limit = new AbortController();
        var timer = setTimeout(function () { limit.abort(); }, 10000);
        fetch("/", { credentials: "same-origin", cache: "no-store", signal: limit.signal }).then(function (r) {
            clearTimeout(timer);
            if (r.status === 401) { location.reload(); return; }
            comesFromOther(r.headers.get("X-PadForge-Build"));
            if (!loadWhenFree()) connect();
        }, function () {
            clearTimeout(timer);
            setTimeout(reconnect, 2000);
        });
    }

    // After an update the program that answers is another build than the one
    // this page came from (words.build), and a page with the old scripts
    // would show it wrong. So the page loads again, at the next moment when
    // nothing it holds would be lost: no window, menu or list is open,
    // nothing is dragged, and no text is being typed. Until then it goes on
    // as it is. A page that a load has not made the program's own does not load a
    // second time for the same build, and one that cannot keep that note
    // does not load again at all, as with the language (languageChanged).
    var BUILD_LOAD = "padforge-build-load", otherBuild = "", freeTimer = null;
    function comesFromOther(build) {
        var own = window.BoxWords && window.BoxWords.build;
        otherBuild = own && build && build !== own ? build : "";
        try { if (sessionStorage.getItem(BUILD_LOAD) === otherBuild) otherBuild = ""; } catch (e) { otherBuild = ""; }
    }

    // Loads the page again once it is free, and says whether it does so now.
    // While the page waits, it looks twice a second. It does not load while
    // the box is away, since the browser would then show its own error page.
    function loadWhenFree() {
        clearTimeout(freeTimer);
        if (!otherBuild) return false;
        if (inUse()) {
            freeTimer = setTimeout(function again() {
                if (Shell.link) loadWhenFree();
                else freeTimer = setTimeout(again, 500);
            }, 500);
            return false;
        }
        try { sessionStorage.setItem(BUILD_LOAD, otherBuild); } catch (e) { return false; }
        location.reload();
        return true;
    }

    // Whether somebody is in the middle of something. The page puts its
    // windows, menus and lists in the body beside its own two parts, or marks
    // them as dialogs. A press that became a drag ends in Safari with the
    // drag's dragend alone (pressAfterDrag).
    var pressed = false, typedIn = null;
    window.addEventListener("pointerdown", function () { pressed = true; }, true);
    ["pointerup", "pointercancel", "dragend"].forEach(function (t) {
        window.addEventListener(t, function () { pressed = false; }, true);
    });
    window.addEventListener("input", function (e) { typedIn = e.target; }, true);
    function inUse() {
        function shows(el) { return el.getClientRects().length > 0; }
        var at = document.activeElement;
        return pressed || !!(dialog || typeBar || switcher || pillDrag || paneOpen)
            || (at === typedIn && at instanceof HTMLElement && at.matches("textarea, input:not([type=checkbox]):not([type=radio]):not([type=range])"))
            || Array.prototype.some.call(document.querySelectorAll("[role=dialog], [role=menu], body > div:not(#shell, #live-said)"), shows);
    }

    // A file the box wrote inside this page's call, such as an exported
    // profile, offered as { op: "transfer", name, url }. A link to the
    // url with the name to save under fetches it once, from this page's
    // own origin, so the access code's cookie goes with it. Nothing goes
    // to the model.
    function saveTransfer(m) {
        if (typeof m.url !== "string" || m.url.indexOf("/transfer/") !== 0) return;
        var a = document.createElement("a");
        a.href = m.url;
        a.download = typeof m.name === "string" ? m.name : "";
        a.hidden = true;
        document.body.appendChild(a);
        a.click();
        a.remove();
    }

    // Text PadForge copied inside this page's call, sent to this page alone
    // as { op: "clipboard", text } ahead of the call's changes, goes on this
    // computer's clipboard, as Clipboard.SetText puts it on Windows'
    // (model/shims/WpfShims.Drawing.cs). The steps are copy-to-clipboard's
    // (index.ts 136-164): navigator.clipboard.writeText on a secure page
    // (https or localhost), and execCommand("copy") over plain http or when
    // the browser refuses the write. A copy the browser refuses leaves this
    // computer's clipboard as it was. Nothing goes to the model.
    function putOnClipboard(m) {
        if (typeof m.text !== "string") return;
        var text = m.text;
        if (window.isSecureContext && navigator.clipboard && navigator.clipboard.writeText)
            navigator.clipboard.writeText(text).then(null, function () { copyByCommand(text); });
        else copyByCommand(text);
    }
    Shell.putOnClipboard = putOnClipboard;

    // An address PadForge opened in the PC's browser inside this page's
    // call, sent to this page alone as { op: "open", url } ahead of the
    // call's changes, opens in a new tab of this browser, as
    // ShellLaunch.Start opens it in Windows' default one. Only
    // an https address opens. The tab gets no opener and no referrer, so
    // the site learns nothing of the box. A browser that refuses the open,
    // since it came after the click's moment, leaves the page as it was.
    function openOnPage(m) {
        if (typeof m.url !== "string" || !/^https:\/\//i.test(m.url)) return;
        window.open(m.url, "_blank", "noopener,noreferrer");
    }

    // execCommand("copy") on a hidden span that the selection holds alone
    // (copy-to-clipboard index.ts 60-91 and 104-134). The selection, and the
    // focus of a text box that held it, come back afterward as
    // toggle-selection puts them back (index.js 2-39).
    function copyByCommand(text) {
        var sel = document.getSelection();
        if (!sel) return false;
        var ranges = [], active = null;
        for (var i = 0; i < sel.rangeCount; i++) ranges.push(sel.getRangeAt(i));
        if (ranges.length && document.activeElement && /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)) {
            active = document.activeElement;
            active.blur();
        }
        sel.removeAllRanges();
        var mark = document.createElement("span"), range = document.createRange(), done = false;
        mark.textContent = text;
        mark.setAttribute("aria-hidden", "true");
        mark.style.cssText = "all: unset; position: fixed; top: 0; clip: rect(0, 0, 0, 0); white-space: pre;"
            + " -webkit-user-select: text; user-select: text;";
        document.body.appendChild(mark);
        try {
            range.selectNodeContents(mark);
            sel.addRange(range);
            done = document.execCommand("copy");
        } catch (e) {
            done = false;
        } finally {
            sel.removeAllRanges();
            mark.remove();
            ranges.forEach(function (r) { sel.addRange(r); });
            if (active) active.focus();
        }
        return done;
    }

    // The box gives up a connection that has stood still for 20 seconds and can
    // tell nobody, since nothing gets there. A page that only listens would go
    // on showing old values. Whatever it sends draws the answer that the
    // connection is gone, and the page connects again. It speaks up when it
    // comes into view, when the network is back, and every ten seconds while
    // it shows. An empty message says nothing to the box's model, for which any
    // other one makes this the page that acted last (model/CoreHost.cs, Apply).
    // The box answers it with an empty one (model/PageServer.cs, Live). A box
    // without power, or out of the network's reach, answers nothing, and the
    // browser would wait for minutes before it gave the connection up. So a
    // page that has heard nothing for 25 seconds since it spoke ends the
    // connection itself. The time a page is out of view does not count, and
    // neither does the wait for the box's state, with which each connection
    // begins. It is one message, which can take longer than that over a weak
    // network, and the box's empty answers wait behind it.
    var SILENT_MS = 25000, line = null, asked = 0, heard = false;
    function speak() {
        if (!line || line.readyState !== 1 || document.visibilityState !== "visible") return;
        if (asked && Date.now() - asked >= SILENT_MS) {
            line.end();
            return;
        }
        if (!asked && heard) asked = Date.now();
        line.send(new Uint8Array(0));
    }

    // The box's clock takes the zone of the computer or phone that shows the
    // page (TakeZone, model/PageServer.cs).
    function zone() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; }
    }

    function connect() {
        var proto = location.protocol === "https:" ? "wss:" : "ws:";
        var ws = line = new WebSocket(proto + "//" + location.host + "/ws?page=" + Shell.ownName + "&zone=" + encodeURIComponent(zone()));
        asked = 0;
        heard = false;
        ws.onopen = function () {
            if (Model) Model.connect(function (msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); });
            setLink(true);
        };
        ws.onmessage = function (ev) {
            asked = 0;
            var m;
            try { m = JSON.parse(ev.data); } catch (e) { return; }
            heard = true;
            if ((m.op === "graph" || m.op === "change") && Model) Model.receive(m);
            else if (m.op === "transfer") saveTransfer(m);
            else if (m.op === "clipboard") putOnClipboard(m);
            else if (m.op === "open") openOnPage(m);
            else if (m.op === "search" && dialog && dialog.answer) dialog.answer(m);
            else if (m.op === "lines" && dialog && dialog.kind === "review" && dialog.review) dialog.review.lines(m);
            else if (m.op === "lineFound" && dialog && dialog.kind === "review" && dialog.review) dialog.review.found(m);
        };
        // When a connection's graph fails, the box closes it with 1011, and
        // the page then waits 30 s before it asks again. After any other
        // close it waits 2 s.
        ws.onclose = function (ev) {
            if (Model) Model.connect(null);
            setLink(false);
            setTimeout(reconnect, ev && ev.code === 1011 ? 30000 : 2000);
        };
        // Ends a connection whose other side is silent. Its close waits for
        // an answer too, so the page goes on as if it had come.
        ws.end = function () {
            var closed = ws.onclose;
            ws.onclose = ws.onmessage = ws.onerror = null;
            try { ws.close(); } catch (e) { }
            closed();
        };
        ws.onerror = function () { try { ws.close(); } catch (e) { } };
    }

    // The pane follows the model: the root, the MainViewModel, each
    // controller of the sidebar and the engine (MainViewModel.Dashboard). A
    // change draws the pane again on the next frame, and a new list of
    // controllers is watched anew.
    var watching = [];

    function watch() {
        watching.forEach(function (off) { off(); });
        watching = [];
        var r = rootOf();
        if (!r || !Model || !Model.on) return;
        watching.push(Model.on(r, "*", function (value, prop) {
            if (prop === "Main" || prop === "Live") watch();
            else if (prop === "SlotMoves") goAlong();
            else if (prop === "AddController") addControllerChanged();
            else if (prop === "TypeBar") typeBarChanged();
            schedule();
        }));
        if (r.Main) {
            watching.push(Model.on(r.Main, "*", function (value, prop) {
                if (prop === "NavControllerItems") { watch(); leaveGonePad(); }
                else if (prop === "StatusText") showStatus(value);
                else if (prop === "SelectedNavTag") followTag(value);
                else if (prop === "RecordingReview") reviewChanged();
                schedule();
            }));
            navItems().forEach(function (n) { watching.push(Model.on(n, "*", schedule)); });
            if (r.Main.Settings) watching.push(Model.on(r.Main.Settings, "*", function (value, prop) {
                if (prop === "ActiveProfileInfo") renderPill();
                else if (prop === "ProfileItems" && switcher) drawSwitcher();
                else if (prop === "SelectedLanguage") languageChanged(value);
            }));
            if (r.Main.Settings) languageChanged(r.Main.Settings.SelectedLanguage);
            renderPill();
        }
        if (r.Live && r.Live.Engine) watching.push(Model.on(r.Live.Engine, "*", schedule));
    }

    // The language the box's interface is in (SelectedLanguage). PadForge
    // rewords its window in place when the language changes
    // (Strings.ChangeCulture), and the page's words are the language's from
    // the moment it loads (data/words.js), so a page whose words are in
    // another language loads again. A load that brings the same words back
    // does not load a second time for that language, and a page that cannot
    // keep that note does not load again at all.
    var LANGUAGE_LOAD = "padforge-language-load";
    function languageChanged(value) {
        var now = window.BoxWords && window.BoxWords.language, tried = null;
        if (!now || typeof value !== "string" || value === "") return;
        try { tried = sessionStorage.getItem(LANGUAGE_LOAD); } catch (e) { tried = null; }
        if (value === now.culture) {
            if (tried !== null) try { sessionStorage.removeItem(LANGUAGE_LOAD); } catch (e) { }
            return;
        }
        if (tried === value) return;
        try { sessionStorage.setItem(LANGUAGE_LOAD, value); } catch (e) { return; }
        location.reload();
    }

    var frame = 0;
    function schedule() {
        if (frame) return;
        frame = requestAnimationFrame(function () {
            frame = 0;
            render();
        });
    }

    // A new graph: the page watches its parts, shows the message line's
    // words, draws the pane and tells the box which page shows. The pills
    // take a dropped device where the box has the drop's call
    // (model/PageRoot.Shell.cs), and the Devices page's rows start a drag
    // while they do (pages/devices.js).
    function onGraph() {
        hiddenTold = false;
        tellHidden();
        watch();
        var r = rootOf();
        showStatus(r && r.Main ? r.Main.StatusText : "");
        var drops = !!r && Array.isArray(r.$commands) && r.$commands.indexOf("OnSidebarCardDrop") >= 0;
        if (drops !== (Shell.takesDeviceDrops === true)) {
            Shell.takesDeviceDrops = drops;
            emit("deviceDrops");
        }
        render();
        leaveGonePad();
        // What the shell holds open over the page. The type bar is for a slot
        // of the state before, the switcher's rows name its profiles, and Add
        // a Controller asks again when its question had no answer.
        closeTypeBar(false);
        drawSwitcher();
        if (dialog && dialog.kind === "add" && !dialog.vm) askAddController(dialog);
        // A page nobody looks at moves the box nowhere when it connects again.
        if (document.visibilityState === "visible") tellCurrent();
        reviewChanged();
    }

    // The message line (MainWindow.xaml 407-440): the MainViewModel's
    // StatusText while it has words. The box clears an informational line
    // once it has stood about five seconds, as MainWindow's status lane does
    // (SweepStatusMessage, MainWindow.xaml.cs 3383-3389 and 3450-3467), and
    // the line fades over 250 ms as it goes (3457-3465).
    var msgTimer = null;
    function showStatus(text) {
        var m = $("message-line");
        clearTimeout(msgTimer);
        if (text) {
            m.classList.remove("fading");
            m.classList.toggle("two", text.indexOf("\n") >= 0);
            m.textContent = text;
            m.hidden = false;
        } else if (!m.hidden) {
            m.classList.add("fading");
            msgTimer = setTimeout(function () {
                m.hidden = true;
                m.classList.remove("fading");
                m.textContent = "";
            }, 250);
        }
    }

    // Files and texts from the page's computer

    // One body posted to /transfer/, which the box answers with a token for
    // the call that reads it (model/PageServer.cs, ReceiveTransfer). Resolves
    // with the token, or with null for a body that the box refused or that
    // did not reach it.
    function post(headers, body) {
        return new Promise(function (resolve) {
            resolve(global.fetch("/transfer/", {
                method: "POST", credentials: "same-origin", cache: "no-store", headers: headers(), body: body
            }));
        }).then(function (r) {
            return r.status === 200 ? r.json() : null;
        }).then(function (answer) {
            return answer && typeof answer.token === "string" ? answer.token : null;
        }).catch(function () { return null; });
    }

    // PadForge's notice for a file or a text that was not taken, over
    // whatever is open. PadForge's own dialogs hand it a path, so it has no
    // word for a file lost on the way, and the notice says what PadForge
    // says of a file it cannot read. The box's reasons are English and stay
    // in its answer.
    function notTaken(title, words) {
        global.BoxDialogWindow.ask({ title: title, subtitle: words, cancel: W.Common_Close });
    }

    // Posts files one after the other and resolves with the tokens, in the
    // files' order, of the files the box took. A file it did not take is
    // left out, and one notice says so after the last file. o.title is the
    // notice's title, the words of the window or the button the files are
    // for. o.open false posts them as a drop, of which the box takes only
    // files with a profile's name. o.each, where given, gets each token as
    // it comes. o.buttons, where given, take no press until the last file is
    // through, and the one that had the focus has it again then.
    Shell.postFiles = function (files, o) {
        var tokens = [], buttons = o.buttons || [], had = document.activeElement;
        buttons.forEach(function (b) { b.disabled = true; });
        return files.reduce(function (before, file) {
            return before.then(function () {
                return post(function () {
                    var head = { "X-PadForge-File": encodeURIComponent(file.name) };
                    if (o.open !== false) head["X-PadForge-Open"] = "1";
                    return head;
                }, file);
            }).then(function (token) {
                if (!token) return;
                tokens.push(token);
                if (o.each) o.each(token);
            });
        }, Promise.resolve()).then(function () {
            buttons.forEach(function (b) { b.disabled = false; });
            if (buttons.indexOf(had) >= 0 && document.activeElement === document.body) had.focus({ preventScroll: true });
            if (tokens.length < files.length) notTaken(o.title, W.Settings_ThemeAddUnreadable);
            return tokens;
        });
    };

    // Posts a pasted text and resolves with its token, or, after a notice,
    // with null. Without a title the notice is titled Paste.
    Shell.postText = function (text, title) {
        return post(function () { return { "X-PadForge-Paste": "1" }; }, text).then(function (token) {
            if (!token) notTaken(title || W.Common_Paste, format(W.Status_PasteFailed_Format, W.Extras_Automation_NotSaved));
            return token;
        });
    };

    // What a screen reader hears (Common/LiveText.cs). A line marked
    // aria-live speaks each new text by itself while it stands on the page.
    // One that comes out of hiding with a new text says nothing, since NVDA
    // passes over a live line's own appearance (nvdaHelper/remote, the
    // show event of a region's root, lines 194-226 of its live region
    // file), where PadForge speaks that text too (LiveText.cs 60-79). So
    // that text goes to a line of its own, which always stands and shows
    // nothing (index.html, live-said). A line's first text, the one it came
    // to the page with, is no change (LiveText.cs 62-65), and neither is a
    // page that opens.
    var sayTimer = null;
    function say(text) {
        var said = $("live-said");
        if (!said || !text) return;
        said.textContent = "";
        clearTimeout(sayTimer);
        sayTimer = setTimeout(function () { said.textContent = text; }, 50);
    }
    Shell.say = say;

    function watchLive() {
        new MutationObserver(function (records) {
            var shown = records.filter(function (r) {
                return r.type === "attributes" && !r.target.hidden && !/^page-/.test(r.target.id);
            });
            if (!shown.length) return;
            var lines = [];
            records.forEach(function (r) {
                if (r.type === "attributes") return;
                var at = r.target.nodeType === 1 ? r.target : r.target.parentElement;
                var line = at && at.closest("[aria-live]");
                if (line && lines.indexOf(line) < 0) lines.push(line);
            });
            var words = lines.filter(function (line) {
                return line.id !== "live-said" && line.getClientRects().length > 0
                    && shown.some(function (r) { return r.target.contains(line); })
                    && !records.some(function (r) {
                        return r.type === "childList" && Array.prototype.some.call(r.addedNodes, function (n) { return n.contains(line); });
                    });
            }).map(function (line) { return line.textContent.trim(); }).filter(Boolean);
            if (words.length) say(words.join(" "));
        }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
    }

    // The pane

    function render() {
        renderSlots();
        renderEngine();
        emit("slots");
    }

    // The controllers' pills (MainWindow.xaml.cs 4176-4604), an entry for
    // each NavControllerItem in the sidebar's order. An entry stays while its
    // slot does, and only its pill is drawn again on a change (4595), so the
    // focus on the entry stays there, and a dialog the entry opened gives the
    // focus back to it (ShellDialog.cs 103-104). The focus on a button of
    // the old pill goes to the same button of the new one (4184-4190,
    // 4596-4604).
    function renderSlots() {
        // A drag holds the pills as they are until it ends (pillDrag).
        if (pillDrag && pillDrag.dragging) { pillDrag.redraw = true; return; }
        var list = $("slot-list");
        var keep = {};
        navItems().forEach(function (item, i) {
            var key = String(item.PadIndex);
            keep[key] = true;
            var entry = null;
            for (var c = list.firstElementChild; c && !entry; c = c.nextElementSibling)
                if (c.getAttribute("data-pad") === key) entry = c;
            if (!entry) entry = makeEntry(item.PadIndex);
            if (list.children[i] !== entry) list.insertBefore(entry, list.children[i] || null);
            drawPill(entry, item);
        });
        Array.prototype.slice.call(list.children).forEach(function (c) {
            if (!keep[c.getAttribute("data-pad")]) c.remove();
        });
        markNav();
    }

    // An entry holds the pill, which opens its controller's page as the
    // sidebar's selection does (NavigateToSlot, 6034-6037).
    function makeEntry(padIndex) {
        var entry = h("div", "slot-entry");
        entry.setAttribute("data-pad", String(padIndex));
        var pill = h("div", "slot-pill");
        pill.setAttribute("role", "link");
        pill.tabIndex = 0;
        pill.addEventListener("click", function () { go("#/pad/" + (padIndex + 1)); });
        pill.addEventListener("pointerdown", function (e) { pillPress(e, pill, padIndex); });
        pill.addEventListener("keydown", function (e) {
            if (e.target === pill && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go("#/pad/" + (padIndex + 1)); }
        });
        entry.appendChild(pill);
        return entry;
    }

    // The pill (4176-4470): the power toggle with its flame, the slot's
    // number, the type chip, the instance and the preset's name, and the X
    // that deletes the controller over the row's end, there while the
    // pointer is on the pill or the keyboard is on the X (4201-4231).
    function drawPill(entry, item) {
        var pill = entry.firstElementChild;
        var p = pillOf(item);
        var typeName = TYPE_NAMES[p.type] || "";
        // "#n", unless the label is empty or carries its # (4434-4440).
        var label = item.InstanceLabel == null ? "" : String(item.InstanceLabel);
        var instance = !label || label.indexOf("#") >= 0 ? label : "#" + label;
        var key = [p.type, item.SlotNumber, instance, item.PresetName, item.IsEnabled, p.lit, p.cooling, p.making, p.tip].join("|");
        if (key !== entry.getAttribute("data-key")) {
            entry.setAttribute("data-key", key);
            var had = pill.contains(document.activeElement) ? document.activeElement.getAttribute("data-part") : null;
            pill.textContent = "";
            // The entry is named by its slot, and its preset is read after
            // the name (4179-4183, AccessibleNames.cs 116-117).
            pill.setAttribute("aria-label", W.Dashboard_Slot + " " + item.SlotNumber);
            if (item.PresetName) pill.setAttribute("aria-description", item.PresetName);
            else pill.removeAttribute("aria-description");
            // The power toggle reads as a toggle named Enabled, on while the
            // slot is, with its tooltip read after its state (4308-4331). A
            // click turns the slot on or off (OnSidebarPowerToggle,
            // 4824-4833) and opens no page.
            var power = h("button", "slot-power");
            power.type = "button";
            power.setAttribute("data-part", "power");
            power.setAttribute("aria-label", W.Common_Enabled);
            power.setAttribute("aria-pressed", item.IsEnabled ? "true" : "false");
            power.title = p.tip;
            var flame = Icons.flame(16, p.lit ? "lit" : p.cooling ? "cooling" : "cold", 1.1);
            if (p.making) flame.classList.add("flash");
            power.appendChild(flame);
            power.addEventListener("click", function (e) {
                e.stopPropagation();
                invoke(rootOf(), "OnSidebarPowerToggle", { PadIndex: item.PadIndex });
            });
            pill.appendChild(power);
            pill.appendChild(h("span", "slot-num", String(item.SlotNumber)));
            // The type chip opens the type bar at the entry's right and opens
            // no page (4406-4432, ShowTypeBar 5609-5712).
            var chip = h("button", "type-chip");
            chip.type = "button";
            chip.setAttribute("data-part", "chip");
            chip.title = typeName;
            chip.setAttribute("aria-label", typeName);
            chip.appendChild(Icons.type(p.type, 13));
            chip.addEventListener("click", function (e) {
                e.stopPropagation();
                openTypeBar(entry, item.PadIndex, chip);
            });
            pill.appendChild(chip);
            pill.appendChild(h("span", "slot-inst", instance));
            // The preset's name fills the rest, and its tooltip carries the
            // whole name (4458-4470).
            var name = h("span", "slot-name", item.PresetName || "");
            name.title = item.PresetName || "";
            pill.appendChild(name);
            // Delete virtual controller, which the box runs on its next pass
            // and which opens no page (OnSidebarDeleteSlot 4941-4946,
            // DeleteSlotDeferred 4954-4957).
            var del = h("button", "slot-delete");
            del.type = "button";
            del.setAttribute("data-part", "delete");
            del.title = W.Main_DeleteVC;
            del.setAttribute("aria-label", W.Main_DeleteVC);
            del.appendChild(Icons.line("close", 9, 1.6));
            del.addEventListener("click", function (e) {
                e.stopPropagation();
                invoke(rootOf(), "DeleteSlotDeferred", { PadIndex: item.PadIndex });
            });
            var host = h("span", "slot-delete-host");
            host.appendChild(del);
            pill.appendChild(host);
            if (had) {
                var again = pill.querySelector('[data-part="' + had + '"]');
                if (again) again.focus();
            }
        }
        pill.classList.toggle("lit", p.lit);
        pill.classList.toggle("cooling", p.cooling);
        pill.classList.toggle("cold", !p.lit && !p.cooling);
        // A turned-off slot's pill recedes further than a cold one
        // (MainWindow.xaml.cs 4511-4514).
        pill.classList.toggle("off", !item.IsEnabled);
    }

    // Moving the pills (MainWindow.xaml.cs 4984-5440). A left press on a
    // pill, not on one of its buttons, marks it (OnCardDragStart,
    // 5003-5016). A move past the drag distance with the button held starts
    // the drag (OnNavViewDragMove, 5019-5042): a copy of the pill as it
    // stands follows the pointer from the place it was taken, the pill goes
    // clear, and the drop starts at the pill's own place (BeginCardDrag,
    // 5065-5100). The release drops it (OnNavViewDragEnd, 5045-5053) and
    // opens no page, Escape cancels it (5056-5063), and so does a move with
    // the button up (5021-5026). A pointer the browser takes back
    // (pointercancel) sends no release, so it ends the drag that way too.
    // A press that never moves that far is a click, which opens the
    // controller. The pills are drawn again after the drag, not during it
    // (3973-3981, 4178, 5369-5379).
    var DRAG_DISTANCE = 4;   // SystemParameters.MinimumHorizontalDragDistance and its vertical twin, Windows' default
    var pillDrag = null;
    var swallowClick = false;

    function pillPress(e, pill, padIndex) {
        if (e.button !== 0 || (pillDrag && pillDrag.dragging)) return;
        pillListen(false);
        pillDrag = null;
        if (e.target.closest("button")) return;
        pillDrag = { pill: pill, pad: padIndex, pointer: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
        pillListen(true);
    }

    function pillListen(on) {
        var f = on ? document.addEventListener : document.removeEventListener;
        f.call(document, "pointermove", pillMove, true);
        f.call(document, "pointerup", pillUp, true);
        f.call(document, "pointercancel", pillCancel, true);
        f.call(document, "keydown", pillKey, true);
    }

    function pillMove(e) {
        var d = pillDrag;
        if (!d || e.pointerId !== d.pointer) return;
        if (!(e.buttons & 1)) {
            if (d.dragging) endPillDrag(true);
            else { pillListen(false); pillDrag = null; }
            return;
        }
        if (d.dragging) updatePillDrag(d, e.clientX, e.clientY);
        else if (Math.abs(e.clientX - d.x) > DRAG_DISTANCE || Math.abs(e.clientY - d.y) > DRAG_DISTANCE)
            beginPillDrag(d, e.clientX, e.clientY);
    }

    function pillUp(e) {
        var d = pillDrag;
        if (!d || e.pointerId !== d.pointer || e.button !== 0) return;
        if (!d.dragging) { pillListen(false); pillDrag = null; return; }
        endPillDrag(false, e.clientX, e.clientY);
        // The release is the drag's (5049-5050): the click it raises opens
        // no page and closes no dialog.
        swallowClick = true;
        setTimeout(function () { swallowClick = false; }, 0);
    }

    function pillCancel(e) {
        var d = pillDrag;
        if (!d || e.pointerId !== d.pointer) return;
        if (d.dragging) endPillDrag(true);
        else { pillListen(false); pillDrag = null; }
    }

    // Escape ends the drag with the button still held. The pill lost the
    // pointer to the drag as it began (5099), so the release that follows
    // opens no page either.
    function pillKey(e) {
        if (!pillDrag || !pillDrag.dragging || e.key !== "Escape") return;
        var pointer = pillDrag.pointer;
        endPillDrag(true);
        e.preventDefault();
        e.stopPropagation();
        // A release the page never saw, outside the window, leaves the next
        // press its own click.
        function up(ev) {
            if (ev.pointerId !== pointer) return;
            done();
            swallowClick = true;
            setTimeout(function () { swallowClick = false; }, 0);
        }
        function done() {
            document.removeEventListener("pointerup", up, true);
            document.removeEventListener("pointerdown", done, true);
        }
        document.addEventListener("pointerup", up, true);
        document.addEventListener("pointerdown", done, true);
    }

    window.addEventListener("click", function (e) {
        if (!swallowClick) return;
        swallowClick = false;
        e.preventDefault();
        e.stopPropagation();
    }, true);

    // GetControllerCardBounds (5385-5405): each pill's edges, in the
    // sidebar's order.
    function pillBounds() {
        return Array.prototype.map.call($("slot-list").children, function (entry) {
            var pill = entry.firstElementChild, r = pill.getBoundingClientRect();
            return { pad: +entry.getAttribute("data-pad"), pill: pill, left: r.left, top: r.top, bottom: r.bottom, width: r.width };
        });
    }

    // _viewModel.Pads[pad].OutputType, which the drag reads for a slot's
    // type (5169, 5175, 5221-5233, 5337-5342).
    function outputTypeOf(padIndex) {
        var pad = Shell.padOf(padIndex);
        return pad ? String(pad.OutputType) : null;
    }

    function beginPillDrag(d, x, y) {
        var cards = pillBounds();
        if (!cards.length) return;
        var pos = -1;
        for (var i = 0; i < cards.length; i++) if (cards[i].pad === d.pad) { pos = i; break; }
        if (pos < 0) return;
        // The copy (CaptureCardVisual, 5407-5427) stands where the pill
        // stood under the pointer, at its size and cut to its edges, so a
        // lit pill's light stays behind. The pill is under the pointer as
        // it is taken, so the copy wears the pointer's fill and the X.
        var r = d.pill.getBoundingClientRect();
        var ghost = d.pill.cloneNode(true);
        ghost.classList.add("slot-ghost");
        ghost.setAttribute("aria-hidden", "true");
        ghost.removeAttribute("tabindex");
        ghost.inert = true;
        ghost.style.width = r.width + "px";
        ghost.style.height = r.height + "px";
        document.body.appendChild(ghost);
        // InsertionLineAdorner (5562-5586): a bar 3 tall in the accent.
        var line = h("div", "slot-insert");
        line.hidden = true;
        document.body.appendChild(line);
        d.dragging = true;
        d.pos = pos;
        d.grab = { x: x - r.left, y: y - r.top };
        d.ghost = ghost;
        d.line = line;
        d.swapMode = false;
        d.swap = -1;
        d.target = null;
        d.drop = pos;
        d.redraw = false;
        d.pill.classList.add("dragging");
        try { d.pill.setPointerCapture(d.pointer); } catch (err) { /* a pointer already gone ends at its next move */ }
        moveGhost(d, x, y);
    }

    function moveGhost(d, x, y) {
        d.ghost.style.left = (x - d.grab.x) + "px";
        d.ghost.style.top = (y - d.grab.y) + "px";
    }

    // UpdateDragPosition (5102-5212). Within 20 of the pills' column, the
    // middle half of another pill of the same type swaps with it, a place
    // above a pill's middle inserts before it, and below the last one
    // inserts at the end. A swap onto another type falls back to the end,
    // and an insert counts only next to a pill of the source's type
    // (IsInsertionInSameTypeGroup, 5214-5236). Past the column nothing is
    // marked and nothing drops.
    function updatePillDrag(d, x, y) {
        moveGhost(d, x, y);
        var cards = pillBounds();
        if (!cards.length) return;
        var colLeft = cards[0].left, colRight = cards[0].left + cards[0].width;
        if (x < colLeft - 20 || x > colRight + 20 || (narrow.matches && !paneOpen)) {
            // Over the Devices page a narrow page's pane gives way, so that
            // the rows a drop can meet are seen.
            if (current === "devices") setPane(false);
            d.swapMode = false;
            d.drop = -1;
            d.swap = -1;
            swapTarget(d, null);
            d.line.hidden = true;
            return;
        }
        var isSwap = false, swapAt = -1, drop = cards.length;
        for (var i = 0; i < cards.length; i++) {
            var edge = (cards[i].bottom - cards[i].top) * 0.25;
            var topEdge = cards[i].top + edge, bottomEdge = cards[i].bottom - edge;
            if (y >= topEdge && y <= bottomEdge) {
                if (i !== d.pos) { isSwap = true; swapAt = i; }
                else drop = d.pos;
                break;
            } else if (y < topEdge) {
                drop = i;
                break;
            }
        }
        var type = outputTypeOf(d.pad);
        if (isSwap && outputTypeOf(cards[swapAt].pad) !== type) isSwap = false;
        if (!isSwap && !sameTypeGroup(drop, type, cards)) drop = -1;
        d.swapMode = isSwap;
        if (isSwap) {
            d.drop = -1;
            d.swap = cards[swapAt].pad;
            d.line.hidden = true;
            swapTarget(d, cards[swapAt].pill);
            return;
        }
        d.drop = drop;
        d.swap = -1;
        swapTarget(d, null);
        if (drop < 0 || drop === d.pos || drop === d.pos + 1) { d.line.hidden = true; return; }
        var lineY = drop === 0 ? cards[0].top - 1
            : drop >= cards.length ? cards[cards.length - 1].bottom + 1
            : (cards[drop - 1].bottom + cards[drop].top) / 2;
        d.line.style.left = cards[0].left + "px";
        d.line.style.top = (lineY - 1) + "px";
        d.line.style.width = cards[0].width + "px";
        d.line.hidden = false;
    }

    function sameTypeGroup(at, type, cards) {
        if (at < 0) return false;
        if (at > 0 && outputTypeOf(cards[at - 1].pad) === type) return true;
        if (at < cards.length && outputTypeOf(cards[at].pad) === type) return true;
        return false;
    }

    // SetSwapHighlight and ClearSwapHighlight (5238-5279): the pill a drop
    // would swap with takes the accent edge, and gives it back after.
    function swapTarget(d, pill) {
        if (d.target === pill) return;
        if (d.target) d.target.classList.remove("swap-target");
        d.target = pill;
        if (pill) pill.classList.add("swap-target");
    }

    // EndCardDrag (5281-5381): the pill shows again, and a drop swaps the
    // two slots (5304-5315) or moves the slot to its place in its type's
    // group (5316-5360). Both run the statements Home's card moves run
    // (2510-2511 and 2516-2517), which the root's SlotSwapRequested and
    // SlotMoveRequested calls carry. A drop that does neither, let go past
    // the pills' column or where the pill moves nowhere, puts the device
    // under the pointer on the pill's controller (5362-5364, pillOnDevice).
    // A drawing asked for during the drag runs now, ahead of the move's
    // own (5369-5379). x and y are the release's place.
    function endPillDrag(cancel, x, y) {
        var d = pillDrag;
        pillDrag = null;
        pillListen(false);
        if (!d || !d.dragging) return;
        try { if (d.pill.hasPointerCapture(d.pointer)) d.pill.releasePointerCapture(d.pointer); } catch (err) { /* already gone */ }
        d.pill.classList.remove("dragging");
        swapTarget(d, null);
        d.ghost.remove();
        d.line.remove();
        if (!cancel) {
            var handled = false;
            if (d.swapMode && d.swap >= 0) {
                invoke(rootOf(), "SlotSwapRequested", { PadIndexA: d.pad, PadIndexB: d.swap });
                handled = true;
            } else if (!d.swapMode && d.drop >= 0) {
                var target = d.drop <= d.pos ? d.drop : d.drop <= d.pos + 1 ? d.pos : d.drop - 1;
                if (target !== d.pos) {
                    var type = outputTypeOf(d.pad), cards = pillBounds(), start = -1;
                    for (var i = 0; i < cards.length; i++) if (outputTypeOf(cards[i].pad) === type) { start = i; break; }
                    if (start >= 0) {
                        invoke(rootOf(), "SlotMoveRequested", { SourcePadIndex: d.pad, TargetVisualPos: target - start });
                        handled = true;
                    }
                }
            }
            if (!handled) pillOnDevice(d.pad, x, y);
        }
        if (d.redraw) renderSlots();
    }

    // TryAssignDeviceFromSidebarDrop (5444-5474): while the Devices page
    // shows, the device whose row is under the pointer goes on the pill's
    // controller, through the root's call of the same name. The Devices
    // page finds the row (Shell.deviceAt, pages/devices.js), since only a
    // row of its lists has a device for its DataContext.
    function pillOnDevice(padIndex, x, y) {
        if (current !== "devices" || typeof Shell.deviceAt !== "function" || typeof x !== "number" || typeof y !== "number") return;
        var device = Shell.deviceAt(x, y);
        if (device) invoke(rootOf(), "TryAssignDeviceFromSidebarDrop", { PadIndex: padIndex, Device: { $ref: device.$id } });
    }

    // Devices dropped on a pill (4589-4593 and 5476-5525). A drag from the
    // Devices page carries the first device's Guid and every device's
    // (pages/devices.js, rowDragStart). Over a pill that drag links, and
    // the pill wears the accent edge (OnSidebarCardDragOver, 5509-5520),
    // which it gives back when the drag leaves it (5522-5525). A drop puts
    // every device it carries on the pill's controller, through the root's
    // OnSidebarCardDrop (5481-5507). WPF raises no DragLeave after a drop
    // (DragDrop.cs 1073-1111), and PadForge's card is made again with its
    // own edge once its controller changes (4595), so the drop gives the
    // edge back here, where a pill outlives its drawing. A pill takes no
    // other drag, which goes on to the window, as the card's handlers act
    // on a device only (5500-5506 and 5511).
    var DEVICE_GUID = "deviceinstanceguid", DEVICE_GUIDS = "deviceinstanceguids";
    var dropLit = null;

    // The pill a drag event is over and its slot, or null.
    function dropPill(e) {
        var list = $("slot-list"), entry = e.target && e.target.closest ? e.target.closest(".slot-entry") : null;
        var pill = entry && list.contains(entry) ? entry.firstElementChild : null;
        return pill && pill.contains(e.target) ? { pill: pill, pad: +entry.getAttribute("data-pad") } : null;
    }

    // GetDataPresent("DeviceInstanceGuid") (5511), which every device drag
    // sets. A browser keeps a drag's types in lowercase.
    function carriesDevice(e) {
        var types = e.dataTransfer ? e.dataTransfer.types : null;
        return !!types && Array.prototype.indexOf.call(types, DEVICE_GUID) >= 0;
    }

    // SetSwapHighlight and ClearSwapHighlight (5248-5279) for a device
    // drag. A pill is lit once, however many DragOver events it hears.
    function lightDrop(pill) {
        if (dropLit === pill) return;
        if (dropLit) dropLit.classList.remove("swap-target");
        dropLit = pill;
        if (pill) pill.classList.add("swap-target");
    }

    // DroppedDevices (5500-5507): every device a drag of several picked
    // rows carries, else the one device every drag carries, as the rows of
    // the root's Devices.
    function droppedDevices(data) {
        var guids;
        try { guids = JSON.parse(data.getData(DEVICE_GUIDS) || "[]"); } catch (err) { guids = []; }
        if (!Array.isArray(guids) || !guids.length) {
            var one = data.getData(DEVICE_GUID);
            guids = one ? [one] : [];
        }
        var r = rootOf(), rows = r && r.Devices && Array.isArray(r.Devices.Devices) ? r.Devices.Devices : [];
        return guids.map(function (g) {
            return rows.filter(function (row) { return row && typeof row === "object" && String(row.InstanceGuid) === String(g); })[0];
        }).filter(Boolean);
    }

    // Runs fn once a device's drag is over whose dragend does not come: a row
    // that has left the page tells nobody here, and Firefox raises none on a
    // row that has moved. No mouse or pointer event comes while a drag runs
    // (HTML, drag and drop), so the first one after its start says it is over.
    // A move with the button still held says nothing: Safari lets one that was
    // on its way arrive after the start. Gives back what stops the wait.
    function dragGone(fn) {
        var stopped = false, types = ["mousemove", "pointerdown"];
        function stop() {
            stopped = true;
            types.forEach(function (t) { document.removeEventListener(t, over, true); });
        }
        function over(e) {
            if (e.type === "mousemove" && e.buttons & 1) return;
            stop();
            fn();
        }
        setTimeout(function () {
            if (!stopped) types.forEach(function (t) { document.addEventListener(t, over, true); });
        }, 0);
        return stop;
    }
    Shell.dragGone = dragGone;

    // The first press after a drag. Safari takes the button for held until a
    // pointerup, and a drag ends without one, so it tells of the next press
    // with mousedown and no pointerdown (WebKit's
    // PointerCaptureController.cpp, pointerIsPressed). What listens for a
    // press hears of that one from here. person says that it is the person's
    // own, though a script raised it (controls/controls.js, restOfPress). A
    // browser raises no mousedown after a pointerdown that a listener took
    // (preventDefault), so the one here goes no further then. No browser
    // raises a pointerdown for a second button pressed while the first is
    // held, so that one is left alone.
    function pressAfterDrag() {
        var dragged = false;
        global.addEventListener("dragstart", function () { dragged = true; }, true);
        global.addEventListener("pointerdown", function () { dragged = false; }, true);
        global.addEventListener("mousedown", function (e) {
            if (!dragged || !e.isTrusted || e.buttons & (e.buttons - 1)) return;
            dragged = false;
            var press = new PointerEvent("pointerdown", {
                bubbles: true, cancelable: true, composed: true, view: global, pointerId: 1, pointerType: "mouse", isPrimary: true,
                clientX: e.clientX, clientY: e.clientY, screenX: e.screenX, screenY: e.screenY, button: e.button, buttons: e.buttons,
                ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey, metaKey: e.metaKey
            });
            press.person = true;
            if (e.target.dispatchEvent(press)) return;
            e.preventDefault();
            e.stopImmediatePropagation();
        }, true);
    }

    function takeDeviceDrops() {
        var list = $("slot-list");
        list.addEventListener("dragover", function (e) {
            var at = dropPill(e);
            if (!at || !Shell.takesDeviceDrops || !carriesDevice(e)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = "link";
            lightDrop(at.pill);
        });
        list.addEventListener("dragleave", function (e) {
            if (dropPill(e)) lightDrop(null);
        });
        list.addEventListener("drop", function (e) {
            var at = dropPill(e);
            if (!at || !Shell.takesDeviceDrops || !carriesDevice(e)) return;
            lightDrop(null);
            var rows = droppedDevices(e.dataTransfer);
            if (!rows.length) return;
            e.preventDefault();
            invoke(rootOf(), "OnSidebarCardDrop", { PadIndex: at.pad, Devices: rows.map(function (r) { return { $ref: r.$id }; }) });
        });
        // A device's drag opens a narrow page's pane, whose pills take the
        // drop, and closes it as it ends. It waits for the drag to have
        // begun, since a page that changes inside dragstart ends the drag.
        var opened = false, wait = null;
        function ended() {
            if (opened) setPane(false);
            opened = false;
            if (wait) wait();
            wait = null;
        }
        document.addEventListener("dragstart", function (e) {
            if (!narrow.matches || paneOpen || !Shell.takesDeviceDrops || !carriesDevice(e)) return;
            opened = true;
            setTimeout(function () { if (opened) setPane(true); }, 0);
            if (wait) wait();
            wait = dragGone(ended);
        });
        document.addEventListener("dragend", ended);
    }

    // The controllers behind a deleted one close up. The page of one of them
    // goes along with it, and the page of the deleted one gives way to Home,
    // whether the delete came from this page or another one (DeleteSlotNow,
    // MainWindow.xaml.cs 4978-5003). The box sends its last deletes, so a
    // page that was behind another tab catches up on each. A page that has
    // just opened took its address from the numbers as they are.
    var slotTurn = null;
    function goAlong() {
        var r = rootOf(), moves = r && Array.isArray(r.SlotMoves) ? r.SlotMoves : [];
        var newest = moves.length ? moves[moves.length - 1].Turn : 0, since = slotTurn;
        slotTurn = newest;
        if (since === null || newest <= since || current !== "pad") return;
        var slot = currentSlot - 1;
        moves.forEach(function (m) { if (m.Turn > since && slot >= 0) slot = m.To[slot]; });
        if (!(slot >= 0)) moveTo("#/home", false, false);
        else if (slot !== currentSlot - 1) {
            history.replaceState(null, "", location.pathname + location.search + "#/pad/" + (slot + 1));
            route();
        }
    }

    // A controller's page whose slot is gone, with a profile that has fewer
    // controllers, gives way to Home once the box has sent its controllers
    // (LeavePageOfMissingController, MainWindow.xaml.cs 5009-5014).
    function leaveGonePad() {
        var r = rootOf();
        if (!r || !r.Main) return;
        goAlong();
        if (current !== "pad") return;
        if (!Shell.navItemOf(currentSlot - 1)) moveTo("#/home", false, false);
    }

    // The type bar (ShowTypeBar 5609-5712, AddRetypeButtons 5719-5824): the
    // seven types in a row at the right of the controller's entry, or
    // centered under a Home card with placement "bottom" (2505-2506 and
    // 5641-5653), the slot's own lit. The box works out which types the
    // slot can take and why not (the root's ShowTypeBar call) and sends
    // them as the root's TypeBar, each by AddChoice's own names
    // (5760-5762). A choice that cannot be taken dims its icon, takes no focus
    // and gives its reason as its tooltip (5760-5780). A click on another
    // type closes the bar and changes the slot's type (ChangeSlotType, 4886
    // on), and a click on the slot's own type only closes it (5795-5800). A
    // press outside the bar closes it (5685-5704), and a press on the chip
    // that opened it closes it without opening it again (5611-5624).
    // Opened from the keyboard, the bar takes the focus on its first choice
    // that can be taken, Tab and the arrows cycle inside it, Escape closes
    // it, and the focus goes back to the chip (KeyboardPopup.cs 35-66).
    // Opened by the pointer, the focus stays where it was.
    var typeBar = null;
    var typeBarClosed = { entry: null, at: 0 };

    function openTypeBar(entry, padIndex, chip, placement) {
        // A bar that is open closes instead (5611-5617).
        if (typeBar) {
            closeTypeBar(true);
            return;
        }
        if (typeBarClosed.entry === entry && Date.now() - typeBarClosed.at < 300) return;
        var r = rootOf();
        var el = h("div", "type-bar");
        el.setAttribute("role", "group");
        el.setAttribute("aria-label", chip.title);
        el.hidden = true;
        el.addEventListener("keydown", typeBarKey);
        document.body.appendChild(el);
        typeBar = { padIndex: padIndex, chip: chip, entry: entry, old: r ? r.TypeBar : null, el: el, fromKeyboard: keyLast,
            below: placement === "bottom" };
        if (!invoke(r, "ShowTypeBar", { PadIndex: padIndex })) closeTypeBar(false);
    }
    Shell.openTypeBar = openTypeBar;

    // With focus true, the focus in the bar goes back to the chip when the
    // bar was opened from the keyboard (KeyboardPopup.cs 54-63).
    function closeTypeBar(focus) {
        if (!typeBar) return;
        var t = typeBar;
        typeBar = null;
        typeBarClosed = { entry: t.entry, at: Date.now() };
        var inBar = t.el.contains(document.activeElement) || document.activeElement === document.body;
        t.el.remove();
        if (focus && t.fromKeyboard && inBar && t.chip.isConnected) t.chip.focus();
    }

    function typeBarKey(e) {
        if (!typeBar || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            closeTypeBar(true);
            return;
        }
        var step = e.key === "Tab" ? (e.shiftKey ? -1 : 1) : e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        var stops = Array.prototype.slice.call(typeBar.el.querySelectorAll(".type-bar-choice:not(.unavailable)"));
        var at = stops.indexOf(document.activeElement);
        if (!stops.length || at < 0) return;
        e.preventDefault();
        stops[(at + step + stops.length) % stops.length].focus();
    }

    function typeBarChanged() {
        var t = typeBar;
        var r = rootOf(), list = r && r.TypeBar;
        if (!t || t.filled || !list || list === t.old) return;
        // The box answers every page, and of two that ask in the same moment
        // each can get the other's list alone. One that does not mark this
        // slot's type is asked for once more. After the bar has its list, any
        // other is another page's.
        var own = list.some(function (c) { return c.active && c.type === outputTypeOf(t.padIndex); });
        if (!own && !t.again) {
            t.again = true;
            t.old = list;
            if (invoke(r, "ShowTypeBar", { PadIndex: t.padIndex })) return;
        }
        t.filled = true;
        t.el.textContent = "";
        list.forEach(function (c) {
            var offered = !!(c.available || c.active);
            var b = h("button", "type-bar-choice" + (c.active ? " active" : "") + (offered ? "" : " unavailable"));
            b.type = "button";
            b.title = c.tip || "";
            b.setAttribute("aria-label", c.name || "");
            b.setAttribute("aria-pressed", c.active ? "true" : "false");
            if (!offered) {
                b.setAttribute("aria-disabled", "true");
                b.tabIndex = -1;
            }
            b.appendChild(Icons.type(typeOf(c.type), 28));
            b.addEventListener("click", function () {
                if (!offered) return;
                closeTypeBar(true);
                if (!c.active) invoke(rootOf(), "ChangeSlotType", { PadIndex: t.padIndex, Type: c.type });
            });
            t.el.appendChild(b);
        });
        // PlacementMode.Right on the entry (4430): the bar's box starts at
        // the entry's right edge and top, and the bar stands 10 inside it,
        // the room its shadow takes (5660). PlacementMode.Bottom on a Home
        // card: the box starts under the card, moved by half of what the
        // card is wider than the box (5641-5653), so the bar is centered
        // under the card, 10 below it. Under a right-to-left line WPF takes
        // the entry's corners through its mirrored transform (Popup.cs
        // 2345-2358), so the bar's box ends at the entry's left edge, and
        // the centered bar stands where it does.
        var box = t.entry.getBoundingClientRect();
        t.el.hidden = false;
        var wide = t.el.offsetWidth, tall = t.el.offsetHeight;
        var cw = document.documentElement.clientWidth, ch = document.documentElement.clientHeight;
        var left, top = box.top + 10;
        if (t.below) left = box.left + (box.width - wide) / 2;
        else if (getComputedStyle(t.entry).direction === "rtl") left = box.left - 10 - wide;
        else left = box.right + 10;
        // A bar that would run out of the window moves back into it, as a
        // popup moves back onto the screen. Where a narrow page has no room
        // beside the entry, the bar goes under it, which keeps the entry in
        // sight.
        if (t.below || left < 0 || left + wide > cw) top = box.bottom + 10;
        t.el.style.left = Math.round(Math.max(0, Math.min(left, cw - wide))) + "px";
        t.el.style.top = Math.round(Math.max(0, Math.min(top, ch - tall))) + "px";
        if (t.fromKeyboard) {
            var first = t.el.querySelector(".type-bar-choice:not(.unavailable)");
            if (first) first.focus();
        }
    }

    // The profile pill (Views/Controls/ProfilePill.xaml and .xaml.cs), in
    // the title bar's trailing part, 8 before its end (MainWindow.xaml
    // 128-131): the word Profile in the tertiary text and 8 after it the
    // Settings view model's ActiveProfileInfo in the primary text, at most
    // 180 wide and cut short with an ellipsis, both at 14, then a chevron
    // 10 by 6 drawn 1.6 wide in the tertiary text, 8 after the name and 1
    // lower. The box is 34 tall, corners 8, a line of 1 in the pill line,
    // padded 12,0,10,0, on the card fill, which lifts to the raised fill
    // under the pointer. It is named and tipped "Active profile:" and the
    // name. A click opens the profile switcher, and a click while it is
    // open closes it (MainWindow.xaml.cs 2441-2447 and 5834-5843).
    //
    // The switcher (ShowProfileSwitcherPopup, 5834-5997): under the pill and
    // 10 in, the room its shadow takes, a box with corners 10, a line of 1
    // in the pill line and 6 inside on the raised fill, its shadow 8 wide at
    // 0.3, 2 down and to the right. In it a list at most 320 tall, its bar
    // always shown, of a row for each of the Profiles page's ProfileItems:
    // the flame, 11 by 13, lit for the active profile and a cold outline 1.1
    // wide for the others, and 6 after it the name, at most 240 wide, cut
    // short, tipped with the name, in the hot ember for the active profile.
    // A row is a plain button padded 8,6, filling the list. Its click closes
    // the switcher and sends ActivateProfileFromSwitcher with the row, which
    // loads its profile (5976-5980 and 5999-6029). A press outside the box
    // closes it, and a press on the pill that closed it opens nothing for
    // 300 ms (5839-5843 and 5850-5853). Opened from the keyboard it takes
    // the focus on its first row, Tab and the arrows cycle inside it,
    // Escape closes it, and the focus goes back to the pill
    // (KeyboardPopup.cs 35-66), as the type bar does. The switcher's flare
    // on an automatic switch is left out: the box switches on no program's
    // focus.
    var switcher = null, switcherClosedAt = 0;

    function profilePill() { return $("tb-profile"); }

    function buildPill() {
        var b = h("button", "tb-pill");
        b.type = "button";
        b.id = "tb-profile";
        b.appendChild(h("span", "tb-pill-label", W.Main_ProfileLabel));
        b.appendChild(h("span", "tb-pill-name"));
        // Stretch Fill on a stroked path fits the geometry into the box
        // less the stroke, half the stroke in from each edge (wpf Shape.cs
        // 574-586): 10 by 5 into 8.4 by 4.4, 0.8 in.
        var ns = "http://www.w3.org/2000/svg";
        var chevron = document.createElementNS(ns, "svg");
        chevron.setAttribute("class", "tb-pill-chevron");
        chevron.setAttribute("width", "10");
        chevron.setAttribute("height", "6");
        chevron.setAttribute("viewBox", "-0.9524 -0.9091 11.9048 6.8182");
        chevron.setAttribute("preserveAspectRatio", "none");
        chevron.setAttribute("aria-hidden", "true");
        var line = document.createElementNS(ns, "path");
        line.setAttribute("d", "M0,0 L5,5 L10,0");
        line.setAttribute("vector-effect", "non-scaling-stroke");
        chevron.appendChild(line);
        b.appendChild(chevron);
        b.addEventListener("click", function () {
            if (switcher) {
                closeSwitcher(true);
                return;
            }
            if (Date.now() - switcherClosedAt < 300) return;
            openSwitcher();
        });
        $("titlebar").querySelector(".tb-trail").appendChild(b);
        renderPill();
    }

    function settingsOf() { var r = rootOf(); return r && r.Main && r.Main.Settings || null; }

    function renderPill() {
        var b = profilePill(), st = settingsOf();
        if (!b) return;
        var name = st && typeof st.ActiveProfileInfo === "string" ? st.ActiveProfileInfo : "";
        b.querySelector(".tb-pill-name").textContent = name;
        var said = W.Profiles_ActiveProfile + " " + name;
        b.title = said;
        b.setAttribute("aria-label", said);
    }

    function openSwitcher() {
        var st = settingsOf(), b = profilePill();
        if (!st || !b || !Array.isArray(st.ProfileItems)) return;
        var el = h("div", "pf-switcher");
        var scroll = el.appendChild(h("div", "pf-switcher-list"));
        scroll.setAttribute("data-ui", "ScrollViewer");
        el.addEventListener("keydown", switcherKey);
        switcher = { el: el, scroll: scroll, fromKeyboard: keyLast };
        drawSwitcher();
        document.body.appendChild(el);
        UI.upgrade(el);
        placeSwitcher();
        if (switcher.fromKeyboard) {
            var first = scroll.querySelector(".pf-switcher-row");
            if (first) first.focus();
        }
    }

    function drawSwitcher() {
        var st = settingsOf();
        if (!switcher || !st) return;
        var scroll = switcher.scroll;
        // A keyboard that is on a row stays on that place in the list.
        var at = Array.prototype.indexOf.call(scroll.querySelectorAll(".pf-switcher-row"), document.activeElement);
        scroll.textContent = "";
        (Array.isArray(st.ProfileItems) ? st.ProfileItems : []).forEach(function (item) {
            if (!item || typeof item !== "object") return;
            var row = h("button", "pf-switcher-row" + (item.IsActive ? " active" : ""));
            row.type = "button";
            if (item.IsActive) row.setAttribute("aria-current", "true");
            var mark = row.appendChild(h("span", "pf-switcher-flame"));
            mark.appendChild(Icons.flame(13, item.IsActive ? "lit" : "cold", 1.1));
            var name = row.appendChild(h("span", "pf-switcher-name", typeof item.Name === "string" ? item.Name : ""));
            name.title = name.textContent;
            row.addEventListener("click", function () {
                closeSwitcher(false);
                invoke(settingsOf(), "ActivateProfileFromSwitcher", { $ref: item.$id });
            });
            scroll.appendChild(row);
        });
        if (UI && UI.refresh) UI.refresh(scroll);
        var rows = scroll.querySelectorAll(".pf-switcher-row");
        if (at >= 0 && rows.length) rows[Math.min(at, rows.length - 1)].focus({ preventScroll: true });
    }

    // Placement Bottom on the pill (5852-5853): the popup's corner at the
    // pill's lower left, the box 10 inside it. A box that would run past
    // the window's right edge moves left, as a popup moves back onto the
    // screen. Under a right-to-left line the corner is the pill's lower
    // right (Popup.cs 2345-2358), and a box that would run past the left
    // edge moves right.
    function placeSwitcher() {
        if (!switcher) return;
        var pill = profilePill(), at = pill.getBoundingClientRect(), el = switcher.el;
        var cw = document.documentElement.clientWidth, left;
        if (getComputedStyle(pill).direction === "rtl") left = Math.min(cw - 10 - el.offsetWidth, Math.max(at.right - 10 - el.offsetWidth, 10));
        else left = Math.max(10, Math.min(at.left + 10, cw - 10 - el.offsetWidth));
        el.style.left = Math.round(left) + "px";
        el.style.top = Math.round(at.bottom + 10) + "px";
    }

    function closeSwitcher(focus) {
        if (!switcher) return;
        var t = switcher;
        switcher = null;
        switcherClosedAt = Date.now();
        var inside = t.el.contains(document.activeElement) || document.activeElement === document.body;
        t.el.remove();
        if (focus && t.fromKeyboard && inside && profilePill()) profilePill().focus();
    }

    function switcherKey(e) {
        if (!switcher || e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            closeSwitcher(true);
            return;
        }
        var step = e.key === "Tab" ? (e.shiftKey ? -1 : 1) : e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
        if (!step) return;
        var stops = Array.prototype.slice.call(switcher.el.querySelectorAll(".pf-switcher-row"));
        var at = stops.indexOf(document.activeElement);
        if (!stops.length || at < 0) return;
        e.preventDefault();
        stops[(at + step + stops.length) % stops.length].focus();
    }

    // The connected mark (MainWindow.xaml 132-168) stands between the pill
    // and Full Screen and is shell/automation.js's.

    // Whether the box offers outside programs, scripts and assistants
    // (OffersOutsidePrograms, model/OutsidePrograms.cs). It does so for its
    // tests alone. A box leaves them out, since scripts do not apply to a
    // device of its own. The page draws their parts only when it does:
    // Automation among the extras (extras.js and home.js), Profiles' External
    // Control (profiles.js), Details' Script ID and the controls' names for
    // scripts (devices.js), and a macro variable's Script Value
    // (pad-macros.js). The connected mark and the question card show for a
    // program alone.
    Shell.outsidePrograms = function () {
        var r = rootOf();
        return !!r && r.OffersOutsidePrograms === true;
    };

    // Full Screen (FullScreenBtn, MainWindow.xaml 168-210, and its click,
    // MainWindow.xaml.cs 6840-6882): the title bar's fourth button, 40 by
    // 32, 10 under the bar's top, after the pill. It is clear at rest and
    // takes the title bar's buttons' fill under the pointer, #17FFFFFF on
    // the dark theme (wpfui TitleBar.xaml 85-90 and 213-219), and its glyph
    // is in the title bar's buttons' color, the secondary text (60). It
    // takes the page's own window to full screen and back, where PadForge
    // takes its window, and it reads as on while the page is full screen
    // (StateToggleButton.cs 15-30). Its glyph is FullScreen, E740, and
    // BackToWindow, E73F, at 12 (208, 6852 and 6877), which
    // FullScreenMaximize24 at 13.96 and FullScreenMinimize24 at 16 stand in
    // for, each where its ink fits the glyph's (controls/symbols.js). The
    // page does not keep the state in the settings, as PadForge does
    // (MainWindowFullScreen, 6880): a browser goes to full screen only on a
    // press, so a page cannot come back to it when it opens. A browser that
    // gives a page no full screen, as Safari on an iPhone, shows no button.
    function buildFullScreen() {
        var b = h("button", "tb-full");
        b.type = "button";
        b.id = "tb-full";
        b.hidden = document.fullscreenEnabled !== true;
        b.setAttribute("aria-label", W.Main_FullScreen);
        b.addEventListener("click", function () {
            if (document.fullscreenElement) {
                document.exitFullscreen().catch(function () { });
            } else {
                document.documentElement.requestFullscreen().catch(function () { });
            }
        });
        document.addEventListener("fullscreenchange", drawFullScreen);
        $("titlebar").querySelector(".tb-trail").appendChild(b);
        drawFullScreen();
    }

    function drawFullScreen() {
        var b = $("tb-full");
        if (!b) return;
        var on = !!document.fullscreenElement;
        b.setAttribute("aria-pressed", on ? "true" : "false");
        b.textContent = "";
        b.appendChild(UI.symbol(on ? "FullScreenMinimize24" : "FullScreenMaximize24", on ? 16 : 13.96));
    }

    // The engine's block (MainWindow.xaml 286-403): the ring and the flame
    // by the Dashboard's EngineStateKey, ember while Running and gold while
    // Idle or Stopping (334-381), the MainViewModel's EngineStatusText, the
    // Dashboard's LiveLine, and the rate as its lead, its number set large
    // and its tail (398-401). The block has no tooltip. While the page has
    // no link, it says Offline, PadForge's word for a device that is away
    // (DeviceRowViewModel.cs 270), since the page cannot tell a stopped box
    // from a lost link, and its rate is the dash.
    function renderEngine() {
        var r = rootOf(), main = r && r.Main, dash = r && r.Live && r.Live.Engine;
        var on = Shell.link && !!dash;
        var key = on ? dash.EngineStateKey : "Stopped";
        var card = $("engine");
        card.classList.toggle("running", key === "Running");
        card.classList.toggle("idle", key === "Idle" || key === "Stopping");
        $("shell").classList.toggle("running", key === "Running");
        // The title bar says Offline while a narrow page's pane is folded
        // (shell.css).
        $("shell").classList.toggle("offline", Shell.offline);
        var ring = card.querySelector(".engine-ring");
        var heat = key === "Running" ? "lit" : key === "Idle" || key === "Stopping" ? "cooling" : "cold";
        if (ring.getAttribute("data-heat") !== heat) {
            ring.setAttribute("data-heat", heat);
            ring.textContent = "";
            ring.appendChild(Icons.flame(15, heat, 1.2));
        }
        card.querySelector(".engine-state").textContent = on && main ? main.EngineStatusText || "" : W.Common_Offline;
        card.querySelector(".engine-live").textContent = on ? dash.LiveLine || "" : "";
        var rate = card.querySelector(".engine-rate");
        rate.textContent = "";
        if (on) {
            rate.appendChild(document.createTextNode(dash.PollingRateLead || ""));
            rate.appendChild(h("b", null, dash.PollingRateNumber == null ? "" : String(dash.PollingRateNumber)));
            rate.appendChild(document.createTextNode(dash.PollingRateTail || ""));
            rate.setAttribute("aria-label", dash.PollingFrequencyText || "");
        } else {
            rate.appendChild(h("b", null, W.Dashboard_PollingDash));
            rate.removeAttribute("aria-label");
        }
    }

    // Pages and routes

    var pages = {};
    var current = null;
    var currentSlot = 0;
    var DEFAULT = "#/home";
    var MAX_PADS = 16;  // InputManager.MaxPads

    Shell.page = function (name, page) { pages[name] = page; };

    // Whether the last input came from the keyboard: a key's press or
    // release, against a button's press or release or the wheel
    // (KeyboardDevice.cs 729-730 and 745-746, MouseDevice.cs 1712-1765).
    var keyLast = false;
    ["keydown", "keyup"].forEach(function (t) {
        window.addEventListener(t, function () { keyLast = true; }, true);
    });
    ["pointerdown", "pointerup", "wheel"].forEach(function (t) {
        window.addEventListener(t, function () { keyLast = false; }, { capture: true, passive: true });
    });

    Shell.keyboardLast = function () { return keyLast; };

    // -- The window's keyboard --
    //
    // MainWindow_PreviewMouseDown_ClearFocus (MainWindow.xaml.cs, wired in
    // its constructor): a press of any button in the window clears the
    // keyboard before the part under it hears the press, unless that part
    // is in a ComboBox, a text box, a PasswordBox or a ListBox
    // (ClickTargetPreservesFocus). The part then takes the keyboard itself
    // where a press of that button gives it. A NumberBox is a TextBox, and
    // Search's query box is one with its icon and its clear button inside.
    //
    // The windows over this one are windows of their own. An open ComboBox
    // or menu holds the mouse, so a press that closes it is its own and
    // clears nothing (wpf ComboBox.cs 1688-1709, MenuBase.cs 151-180).
    var KEEPS = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=file]), textarea, " +
        "[contenteditable], [role=combobox], [role=listbox], .ui-combo, .text-box, [data-ui=NumberBox], [data-ui=EditableComboBox], " +
        ".dv-search, .pm-search, [data-clear], .check-list";
    function clearsKeyboard(e) {
        var t = e.target;
        if (!(t instanceof Element) || !$("shell").contains(t) || t.closest(KEEPS)) return false;
        return !UI.listOpen() && !document.querySelector("[role=menu]");
    }
    function clearKeyboard() {
        var at = document.activeElement;
        if (!at || at === document.body || !$("shell").contains(at)) return;
        held = at;
        at.blur();
    }
    // A finger's press can turn into a scroll, which is no press of the
    // mouse, so its clear waits for the mousedown of a tap. A part that has
    // taken the keyboard since the finger came down keeps it.
    var fingerHeld = null;
    window.addEventListener("pointerdown", function (e) {
        fingerHeld = null;
        if (!clearsKeyboard(e)) return;
        if (e.pointerType === "touch") fingerHeld = document.activeElement;
        else clearKeyboard();
    }, true);
    window.addEventListener("mousedown", function (e) {
        if (fingerHeld && fingerHeld === document.activeElement) clearKeyboard();
        fingerHeld = null;
        // A browser gives a button the focus on a right or a middle press.
        // No part of the window outside those above takes the keyboard on
        // one. A middle press off the controls still scrolls the page the
        // browser's way.
        if (e.button === 2 || (e.button === 1 && e.target instanceof Element && e.target.closest("button, a[href], label, input, [tabindex='0']")))
            if (clearsKeyboard(e)) e.preventDefault();
    }, true);

    // The control the window keeps, the one that held its keyboard last
    // (wpf KeyboardNavigation.cs 907-912, UpdateFocusedElement). A cleared
    // keyboard leaves it (KeyboardDevice.cs 99-102). When the window takes
    // the keyboard again, that control gets it if it is still in the window
    // and can take it (FrameworkElement.cs 5321-5340, FocusManager.cs
    // 128-151): when a menu or a window over it closes, and when the
    // browser's window or tab comes back.
    var held = null;
    document.addEventListener("focusin", function (e) {
        if (e.target instanceof HTMLElement && $("shell").contains(e.target)) held = e.target;
    }, true);
    Shell.keyboardBack = function () {
        var at = document.activeElement;
        if (at && at !== document.body) return;
        if (!held || !$("shell").contains(held) || held.disabled || held.closest("[inert]") || !held.getClientRects().length) return;
        held.focus({ preventScroll: true });
    };
    window.addEventListener("focus", function (e) { if (e.target === window) Shell.keyboardBack(); });

    // Tab while no control holds the keyboard goes from the window to its
    // first tab stop (wpf KeyboardNavigation.cs 983-986 and 2063-2067),
    // where a browser goes on from the place of the last press or of a part
    // that has gone. Shift+Tab goes nowhere in WPF (2254-2345) and is left
    // to the browser. While a dialog is open the window is off and the
    // dialog takes Tab.
    window.addEventListener("keydown", function (e) {
        if (e.key !== "Tab" || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || e.defaultPrevented || e.isComposing) return;
        var at = document.activeElement;
        if (at && at !== document.body) return;
        var first = UI.tabStops($("shell"))[0];
        if (!first) return;
        e.preventDefault();
        first.focus();
    });

    // With focus true, the page takes the focus once it shows (takeFocus).
    var focusNext = false;
    // A move the page makes for a person, by a controller's entry, a
    // sidebar item, Search's results or a page's link, sends the box the
    // tag of the page it opens, the page that shows too, as PadForge's own
    // moves do (SelectNavItemByTag, MainWindow.xaml.cs 6366-6373, and
    // ActivateNavItem, 4611-4631). route passes it to tell.
    var activated = false;

    function go(hash, focus) { moveTo(hash, focus, true); }
    function moveTo(hash, focus, act) {
        focusNext = !!focus;
        activated = !!act;
        if (location.hash === hash) route();
        else location.hash = hash;
    }
    Shell.go = go;

    // Puts the focus on the page's first control once the page shows,
    // unless it is in the page already, by the page's own focusFirst
    // (PadPage.xaml.cs 2578-2590). PadForge asks it for a controller opened
    // from the keyboard: a tile of Add a Controller and Search's controller
    // result (MainWindow.xaml.cs 6264-6281, SearchNavigator.cs 65-67 and
    // 162-167). One opened by the pointer leaves the focus where it is.
    function takeFocus(page) {
        if (!page.focusFirst || page.root.hidden || page.root.contains(document.activeElement)) return;
        page.focusFirst(page.root);
    }

    // A page's address: #/name, or #/pad/n for the controller of slot n,
    // the number in its tag (Pad1 to Pad16).
    function parse(hash) {
        var m = /^#\/([a-z]+)(?:\/(\d+))?$/.exec(hash || "");
        if (!m || !pages[m[1]]) return null;
        if (m[1] === "pad" ? !(+m[2] >= 1 && +m[2] <= MAX_PADS) : m[2] != null) return null;
        return { name: m[1], slot: m[2] ? +m[2] : 0 };
    }

    // The slot index of the controller whose page shows, or -1.
    Shell.padIndex = function () { return current === "pad" ? currentSlot - 1 : -1; };

    function route() {
        var act = activated;
        activated = false;
        var r = parse(location.hash);
        if (!r) {
            history.replaceState(null, "", location.pathname + location.search + DEFAULT);
            r = parse(DEFAULT);
        }
        // PadForge closes Add a Controller and Search as the page changes,
        // and the review stays (MainWindow.xaml.cs 6967-6973).
        if (dialog && dialog.kind !== "review") closeDialog(false);
        closeTypeBar(false);
        setPane(false);
        if (global.BoxPadKit) global.BoxPadKit.closeContextMenu();
        Object.keys(pages).forEach(function (name) {
            var p = pages[name];
            if (!p.root) return;
            if (name !== r.name && !p.root.hidden) {
                p.root.hidden = true;
                if (p.hide) p.hide(p.root);
            }
        });
        var page = pages[r.name];
        if (!page.root) {
            page.root = h("div", "page");
            page.root.id = "page-" + r.name;
            // Each page scrolls in a plain ScrollViewer, which takes WPF-UI's
            // bar (ScrollViewer.xaml 47-64 and 72).
            page.root.setAttribute("data-ui", "ScrollViewer");
            $("pages").appendChild(page.root);
            if (page.build) page.build(page.root);
            UI.upgrade(page.root);
        }
        page.root.hidden = false;
        current = r.name;
        currentSlot = r.slot;
        if (r.slot) padShown = r.slot - 1;
        if (page.show) page.show(page.root, r);
        markNav();
        if (focusNext) {
            focusNext = false;
            takeFocus(page);
        }
        tell(tagOf(r), act);
        leaveGonePad();
    }

    // The pane of a narrow page. PadForge's window is never narrower than
    // 900 and keeps its pane open (MainWindow.xaml, MinWidth and
    // PaneDisplayMode). A phone or a tablet held upright is narrower than
    // that, so there the pane folds as WinUI's NavigationView, the model of
    // WPF-UI's, folds its own at its narrowest (NavigationView.cpp,
    // UpdateAdaptiveLayout): a button in the title bar opens it over the
    // page. A pick in it closes it, the entry of the page that shows
    // included (ClosePaneIfNeccessaryAfterItemIsClicked), and so do Escape,
    // a press beside it (AttemptClosePaneLightly) and the focus going
    // elsewhere. Opened from the keyboard it takes the focus, and closed
    // with the focus in it, it gives the focus to its button.
    var narrow = window.matchMedia("(max-width: 899.98px)");
    var paneOpen = false;
    function setPane(open) {
        open = open && narrow.matches;
        if (open === paneOpen) return;
        paneOpen = open;
        var pane = $("pane"), button = $("tb-pane");
        $("shell").classList.toggle("pane-open", open);
        button.setAttribute("aria-expanded", open ? "true" : "false");
        if (open) {
            var first = pane.querySelector("[aria-current]") || pane.querySelector(".nav-item");
            if (keyLast) first.focus();
            return;
        }
        closeTypeBar(false);
        if (keyLast && narrow.matches && pane.contains(document.activeElement)) button.focus();
    }

    function buildPane() {
        var button = $("tb-pane");
        button.title = W.Search_Group_Pages;
        button.setAttribute("aria-label", W.Search_Group_Pages);
        button.appendChild(UI.symbol("Navigation24", 20));
        button.addEventListener("click", function () { setPane(!paneOpen); });
        // The buttons on a controller's entry keep their clicks to
        // themselves, so the pane stays open for them.
        document.addEventListener("click", function (e) {
            if (!paneOpen || !(e.target instanceof Element) || e.target.closest("#tb-pane, .type-bar")) return;
            if (!e.target.closest("#pane") || e.target.closest(".nav-item, .slot-pill, #add-controller")) setPane(false);
        });
        document.addEventListener("focusin", function (e) {
            if (paneOpen && e.target instanceof Element && !e.target.closest("#pane, #tb-pane, .type-bar")) setPane(false);
        });
        narrow.addEventListener("change", function () { setPane(false); });
    }

    // The box's name for each page, the tag NavigateToTag takes
    // (MainWindow.xaml.cs 6941-6995): the sidebar's items' tags
    // (MainWindow.xaml 254 and 259, MainWindow.xaml.cs 3839-3871), and Pad
    // with the slot's number for a controller (MainViewModel.cs 16-130).
    var TAGS = { home: "Home", devices: "Devices", profiles: "Profiles", extras: "Extras", settings: "Settings", about: "About" };
    function tagOf(r) { return r.name === "pad" ? "Pad" + r.slot : TAGS[r.name]; }
    function hashOf(tag) {
        var m = /^Pad(\d+)$/.exec(tag || "");
        if (m) return "#/pad/" + m[1];
        for (var k in TAGS) if (TAGS[k] === tag) return "#/" + k;
        return null;
    }

    // Tells the box which page shows, as the sidebar's selection does
    // (NavView_SelectionChanged, MainWindow.xaml.cs 6929-6939). The box's
    // InputService then keeps that page's parts current (6990-6994), and
    // its Dashboard gives the shown controller's summary (6979-6984). Each
    // tag sent is kept for 5 s, or until the box's SelectedNavTag comes back
    // with it. NavigateToTag binds the controller's page anew for any
    // controller's tag, the one showing too (6986-6988), and BindPadPage
    // builds the slot's picker lists anew (7012-7014). PadForge's window
    // sends a tag on each move it makes for a person and on each click in
    // its sidebar, to the page that shows too (ActivateNavItem 4611-4631,
    // SelectNavItemByTag 6366-6373, NavView_ItemInvoked 6440-6458 and
    // 6943-6945), and the page sends those always. PadForge sends none on
    // its focus. The page also tells the box on its focus, on its coming
    // back into view and on each graph (tellCurrent), on an address it did
    // not make itself, and after following a move the box made itself
    // (followTag). Those send no tag the box already holds while no tag
    // sent waits for its answer.
    var sentTags = [];
    function tell(tag, always) {
        if (!tag) return;
        var now = Date.now(), r = rootOf();
        sentTags = sentTags.filter(function (s) { return now - s.at < 5000; });
        var held = !sentTags.length && !!(r && r.Main && r.Main.SelectedNavTag === tag);
        if (held && !always) return;
        if (!invoke(r, "NavigateToTag", tag)) return;
        // A tag the box already holds draws no answer: SelectedNavTag
        // raises its change only when its value changes (MainViewModel.cs
        // 423, and the box sends what is raised, Channel.cs, OnPropertyChanged), so
        // nothing is kept to wait for one.
        if (!held) sentTags.push({ tag: tag, at: now });
    }
    function tellCurrent() {
        var r = parse(location.hash);
        if (r) tell(tagOf(r));
    }
    // NavView_ItemInvoked sends the selected item's tag again on every
    // click in the sidebar, Add a Controller's included (MainWindow.xaml.cs
    // 6440-6458 and 6943-6945). A sidebar item's link to the page that
    // shows changes no address, so its click sends the tag here.
    function resend() {
        var r = parse(location.hash);
        if (r) tell(tagOf(r), true);
    }

    // The box moves to another page after a call of the page's own:
    // CreateController opens the new controller's page (6275-6280). For 10 s
    // after it, the page follows the box's next SelectedNavTag that is no
    // echo of its own. Any other change came from another page on the same
    // box and is left alone: PadForge has one window, and each page keeps its
    // own. A page that makes the call says so through Shell.expectMove. A
    // delete needs none of this, since each page leaves a deleted controller
    // or goes along with a moved one by itself (goAlong).
    var moving = null;
    function expectMove(focus) {
        if (moving) clearTimeout(moving.timer);
        moving = { focus: !!focus, timer: setTimeout(function () { moving = null; }, 10000) };
    }
    Shell.expectMove = expectMove;
    function followTag(tag) {
        var now = Date.now();
        sentTags = sentTags.filter(function (s) { return now - s.at < 5000; });
        for (var i = 0; i < sentTags.length; i++) {
            if (sentTags[i].tag !== tag) continue;
            sentTags.splice(0, i + 1);
            return;
        }
        if (!moving) return;
        var focus = moving.focus;
        clearTimeout(moving.timer);
        moving = null;
        var hash = hashOf(tag);
        if (hash) moveTo(hash, focus, false);
    }

    // The entry of the page that shows is chosen, unless a dialog stands
    // over the page area (MainWindow.xaml.cs 6196, 6236). On a controller's
    // page, its pill is the one picked.
    function markNav() {
        var sel = dialog ? null : current;
        var items = document.querySelectorAll("#pane .nav-item");
        for (var i = 0; i < items.length; i++) {
            var on = items[i].getAttribute("data-page") === sel;
            items[i].classList.toggle("active", on);
            if (on) items[i].setAttribute("aria-current", "page");
            else items[i].removeAttribute("aria-current");
        }
        var entries = document.querySelectorAll("#slot-list .slot-entry");
        for (var j = 0; j < entries.length; j++) {
            var picked = sel === "pad" && entries[j].getAttribute("data-pad") === String(currentSlot - 1);
            entries[j].firstElementChild.classList.toggle("picked", picked);
            if (picked) entries[j].firstElementChild.setAttribute("aria-current", "page");
            else entries[j].firstElementChild.removeAttribute("aria-current");
        }
    }

    // Dialogs over the page area (Controls/ShellDialog.cs,
    // ControllerIcons.xaml 1426-1467): the ground and the frame, kind
    // "search", "add" or "review". Escape closes Search and Add a Controller
    // and gives the focus back to what opened it (ShellDialog.cs 93-112,
    // MainWindow.xaml.cs 2413, 6107), and asks the box to close the review.
    // Search also closes on a press on its ground (MainWindow.xaml 470,
    // ShellDialog.cs 57-65 and 114-124), or outside it on the pane or the
    // title bar, its box there excepted (MainWindow.xaml.cs 6146-6157). Add
    // a Controller closes when a sidebar entry opens a page, the page that
    // shows included (ActivateNavItem, 4607-4619), and stays open on any
    // other press. One dialog shows at a time. The review that another took
    // the place of comes back as that one closes, since the box holds it
    // until it is closed and Home does not offer its recording meanwhile.
    // reviewOpener is what the review gives the focus back to then.

    var dialog = null;

    function openDialog(kind, label, opener) {
        var was = removeDialog();
        setPane(false);
        var ground = h("div", "shell-dialog");
        var frame = h("div", "shell-dialog-frame " + kind);
        frame.setAttribute("role", "dialog");
        frame.setAttribute("aria-modal", "true");
        frame.setAttribute("aria-label", label);
        ground.appendChild(frame);
        // The ground scrolls in a plain ScrollViewer (ControllerIcons.xaml
        // 1443).
        ground.setAttribute("data-ui", "ScrollViewer");
        // A press on the ground leaves the focus where it is, since the
        // ground takes none (ControllerIcons.xaml 1434), and closes Search.
        // A press on its scroll bar does neither (ShellDialog.cs 118-121):
        // the bar stands beside the ground, so its presses never reach it.
        ground.addEventListener("mousedown", function (e) {
            if (e.target !== ground) return;
            e.preventDefault();
            if (kind === "search") closeDialog(true);
        });
        $("content").appendChild(ground);
        UI.upgrade(ground);
        dialog = { kind: kind, ground: ground, frame: frame, opener: opener || document.activeElement,
            reviewOpener: was && (was.kind === "review" ? was.opener : was.reviewOpener) };
        $("pages").setAttribute("inert", "");
        markNav();
        return dialog;
    }

    // Takes the open dialog off the page and returns it, or null.
    function removeDialog() {
        if (!dialog) return null;
        var d = dialog;
        dialog = null;
        if (d.closed) d.closed();
        if (d.ground.boxBar) d.ground.boxBar.stop();
        d.ground.remove();
        $("pages").removeAttribute("inert");
        markNav();
        return d;
    }

    function closeDialog(returnFocus) {
        var d = removeDialog();
        if (!d) return;
        // What opened it can stand in a narrow page's folded pane, whose
        // button then takes the focus.
        var to = d.opener && narrow.matches && $("pane").contains(d.opener) ? $("tb-pane") : d.opener;
        if (returnFocus && to && to.focus) to.focus();
        if (d.kind !== "review") reviewChanged(d.reviewOpener);
    }
    Shell.closeDialog = closeDialog;

    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && paneOpen && !e.defaultPrevented) {
            e.preventDefault();
            setPane(false);
        } else if (e.key === "Escape" && dialog && !e.defaultPrevented) {
            e.preventDefault();
            if (dialog.kind === "review") closeReview();
            else closeDialog(true);
        } else if ((e.key === "k" || e.key === "K") && e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
            e.preventDefault();
            openSearch();
        } else if (e.key === "Tab" && dialog && !e.ctrlKey && !e.altKey && !e.metaKey && !e.defaultPrevented) {
            cycle(e);
        }
    });

    // Tab cycles inside a dialog (ControllerIcons.xaml 1436, ShellDialog.cs
    // 15): past its last stop to its first, and back.
    function cycle(e) {
        var at = document.activeElement;
        if (!dialog.frame.contains(at)) return;
        var stops = Array.prototype.filter.call(dialog.frame.querySelectorAll("button, input, select, textarea, a[href], [tabindex]"), function (el) {
            return el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0;
        });
        if (!stops.length) return;
        var on = stops.some(function (el) {
            return !el.contains(at) && at.compareDocumentPosition(el) & (e.shiftKey ? Node.DOCUMENT_POSITION_PRECEDING : Node.DOCUMENT_POSITION_FOLLOWING);
        });
        if (on) return;
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0]).focus();
    }

    document.addEventListener("mousedown", function (e) {
        if (typeBar && !typeBar.el.contains(e.target)) closeTypeBar(true);
        if (switcher && !switcher.el.contains(e.target)) closeSwitcher(true);
        if (!dialog || dialog.kind !== "search" || $("content").contains(e.target)) return;
        if ($("tb-search").contains(e.target)) return;
        // A press in a window over the page, a dialog or a window beside
        // it (pages/profiles.js), never reaches the main window's handler
        // that closes Search (MainWindow.xaml.cs 6146-6157).
        if (e.target instanceof Element && e.target.closest(".pr-dialog-layer")) return;
        closeDialog(false);
    }, true);

    // A sidebar entry that opens a page closes Add a Controller
    // (ActivateNavItem, MainWindow.xaml.cs 4607-4619). The pill's power
    // toggle, type chip and X open none (4826, 4429 and 4943), so a click
    // on one of them leaves it open.
    document.addEventListener("click", function (e) {
        if (!dialog || dialog.kind !== "add" || !(e.target instanceof Element)) return;
        if (e.target.closest("#pane .nav-item, #slot-list .slot-pill") && !e.target.closest(".type-chip, .slot-power, .slot-delete")) closeDialog(false);
    }, true);

    // A key hint (Controls/KeyHint): the format's words with each key in
    // a chip.
    function hint(fmt, keys) {
        var line = h("span", "key-hint");
        fmt.split(/(\{\d+\})/).forEach(function (part) {
            var m = /^\{(\d+)\}$/.exec(part);
            if (m) line.appendChild(h("span", "key-chip", keys[+m[1]]));
            else if (part) line.appendChild(document.createTextNode(part));
        });
        return line;
    }

    // Search (Views/SearchPanel.xaml): the query, the results under their
    // group labels, and a foot of key hints. The box runs PadForge's own
    // Search for each page that is open (model/PageRoot.Search.cs). The page
    // sends the words as they are typed and draws the lines that come back in
    // the box's order: each group's best five, the documentation last. Each
    // line says where it opens, and shell/landing.js goes there.

    // The words Search had when it last closed, and where its list was
    // scrolled. PadForge keeps one Search for the window's life and shows
    // and hides it (ShellDialog.cs 84-105), so it opens again on its words
    // (SearchViewModel.cs 92-99, MainWindow.xaml.cs 6159-6202) with its list
    // where it was.
    var searchWords = "", searchScroll = 0;

    // Every question to the box has a number, and an answer to an older one
    // is dropped. The controller page shown last is the one whose settings
    // the box looks through first, as PadForge's page stays bound to it.
    var searchSeq = 0, padShown = -1;

    // No name in PadForge is near this long. A long text pasted by mistake
    // would hold up the box's other pages while it was searched for, and past
    // the longest message the box takes it would get no answer.
    var MOST_WORDS = 500;

    function askSearch(call, words) {
        var r = rootOf();
        searchSeq++;
        if (r && Model && Model.invoke) Model.invoke(r, call, { seq: searchSeq, words: words.slice(0, MOST_WORDS), pad: padShown });
    }

    function openSearch() {
        if (dialog && dialog.kind === "search") {
            dialog.input.focus();
            dialog.input.select();
            return;
        }
        // Opening Search closes the type bar (MainWindow.xaml.cs 6177).
        closeTypeBar(false);
        // What had the focus takes it back (6192, 6211-6213).
        var d = openDialog("search", W.Search_Title, document.activeElement);
        var frame = d.frame;
        var query = h("div", "search-query");
        query.appendChild(Icons.line("search", 18, 1.8));
        var input = h("input");
        input.type = "text";
        input.placeholder = W.Search_Placeholder;
        input.setAttribute("aria-label", W.Search_Placeholder);
        input.autocomplete = "off";
        input.spellcheck = false;
        input.value = searchWords;
        query.appendChild(input);
        var esc = h("button", "key-chip", W.Key_Escape);
        esc.type = "button";
        esc.setAttribute("aria-label", W.Common_Close);
        esc.addEventListener("click", function () { closeDialog(true); });
        query.appendChild(esc);
        frame.appendChild(query);
        var none = h("div", "search-none");
        none.hidden = true;
        frame.appendChild(none);
        var results = h("div", "search-results");
        results.setAttribute("role", "listbox");
        results.setAttribute("aria-label", W.Search_Results);
        // A WPF-UI ListBox, whose PassiveScrollViewer takes the plain bar
        // (ListBox.xaml 37, ScrollViewer.xaml 73). Neither the list nor its
        // ScrollViewer is a tab stop (ListBox.cs 61, ScrollViewer.cs 2913),
        // and the ScrollViewer takes the focus on a press (1123-1128).
        results.setAttribute("data-ui", "ScrollViewer");
        results.tabIndex = -1;
        frame.appendChild(results);
        UI.upgrade(results);
        // Tells a screen reader which result is picked while the focus
        // stays in the query box (SearchPanel.xaml 190-193,
        // SearchViewModel.cs 79-81).
        var said = h("div", "search-said");
        said.setAttribute("aria-live", "polite");
        frame.appendChild(said);
        var foot = h("div", "search-foot");
        foot.appendChild(hint(W.Search_Hint_Move_Format, [W.Search_Key_Up, W.Search_Key_Down]));
        foot.appendChild(hint(W.Search_Hint_Open_Format, [W.Key_Enter]));
        foot.appendChild(hint(W.Search_Hint_Anywhere_Format, [W.Key_Control + " K"]));
        frame.appendChild(foot);

        // The results keep to what the page area leaves under the dialog's
        // 40 above and below, less the query row and the foot, and 96 at
        // least (SearchPanel.xaml.cs 70-77). This runs as Search opens and
        // when the page area's size changes (MainWindow.xaml.cs 6108, 6200).
        function fit() {
            var room = d.ground.getBoundingClientRect().height - 80 - query.getBoundingClientRect().height
                - foot.getBoundingClientRect().height - 2;
            results.style.maxHeight = Math.max(96, room) + "px";
        }
        var sizes = new ResizeObserver(fit);
        sizes.observe(d.ground);
        var offGraph = null;
        d.closed = function () {
            sizes.disconnect();
            if (offGraph) offGraph();
            askSearch("SearchClose", "");
            document.removeEventListener("mousedown", press, true);
            searchScroll = results.scrollTop;
        };

        var shown = [], picked = -1;

        function select(i) {
            if (shown[picked]) {
                shown[picked].row.classList.remove("selected");
                shown[picked].row.setAttribute("aria-selected", "false");
            }
            picked = i;
            var r = shown[picked];
            if (r) {
                r.row.classList.add("selected");
                r.row.setAttribute("aria-selected", "true");
            }
            said.textContent = r ? r.line.said : "";
        }

        // ListBox.ScrollIntoView: the least scroll that shows the row's
        // whole box (ScrollContentPresenter.cs 631-673).
        function reveal(row) {
            var box = results.getBoundingClientRect(), r = row.getBoundingClientRect();
            var top = results.scrollTop, view = results.clientHeight, bottom = top + view;
            var childTop = top + r.top - box.top, childBottom = childTop + r.height;
            var above = childTop < top && childBottom < bottom;
            var below = childBottom > bottom && childTop > top;
            var larger = r.height > view;
            if ((above && !larger) || (below && larger)) results.scrollTop = childTop;
            else if (above || below) results.scrollTop = childBottom - view;
        }

        // The pick moves by delta and stops at either end, at the first when
        // none is picked (SearchViewModel.cs 121-129), and the list shows it
        // (SearchPanel.xaml.cs 37-38).
        function move(delta) {
            if (!shown.length) return;
            select(Math.max(0, Math.min(shown.length - 1, picked < 0 ? 0 : picked + delta)));
            reveal(shown[picked].row);
        }

        function open(i) {
            var r = shown[i];
            if (!r) return;
            var keys = keyLast;
            closeDialog(false);
            Shell.land(r.line.go, keys);
        }

        // The box's answer to the words in the query. More of it can come a
        // moment later, once the box has read the other controllers, and the
        // picked result then stays picked where it is still in the list
        // (SearchViewModel.Run and SameResult). After new words the first is
        // picked. The list keeps its scroll.
        var answered = 0, opens = false;

        function draw(m) {
            var again = m.seq === answered && shown[picked] ? shown[picked].key : null, at = -1;
            answered = m.seq;
            results.textContent = "";
            shown = [];
            picked = -1;
            var group = null;
            m.rows.forEach(function (e) {
                if (e.group !== group) results.appendChild(h("div", "search-group", group = e.group));
                var row = h("div", "search-row");
                row.setAttribute("role", "option");
                row.setAttribute("aria-selected", "false");
                row.setAttribute("aria-label", e.said);
                var text = h("div", "sr-text"), title = h("div", "sr-title");
                title.appendChild(h("bdi", "", e.title));
                if (e.qualifier) {
                    title.appendChild(document.createTextNode(" "));
                    title.appendChild(h("bdi", "sr-qualifier", e.qualifier));
                }
                text.appendChild(title);
                if (e.where) text.appendChild(h("div", "sr-where", e.where));
                row.appendChild(text);
                if (e.value) row.appendChild(h("div", "sr-value" + (e.number ? " number" : ""), e.value));
                // A dialog and the button that opens it go to one place,
                // so a line is known by its words as well.
                var index = shown.length, key = JSON.stringify([e.group, e.title, e.qualifier, e.where, e.go]);
                // A row opens on the left button's release over it, and
                // the pointer picks nothing (SearchPanel.xaml 18,
                // SearchPanel.xaml.cs 55-58).
                row.addEventListener("mouseup", function (ev) {
                    if (ev.button === 0 && !held) open(index);
                });
                results.appendChild(row);
                if (key === again) at = index;
                shown.push({ line: e, row: row, key: key });
            });
            // The line that says nothing matches, over the documentation's
            // result (SearchViewModel.cs 105-108).
            none.hidden = !m.none;
            none.textContent = m.none;
            results.hidden = !shown.length;
            foot.classList.toggle("bare", !shown.length);
            select(at >= 0 ? at : shown.length ? 0 : -1);
        }

        // Enter opens the first result of the words that show. Pressed before
        // the box has answered them, it waits for the answer.
        d.answer = function (m) {
            if (m.seq !== searchSeq) return;
            draw(m);
            d.placed();
            if (!opens) return;
            opens = false;
            open(picked);
        };

        input.addEventListener("input", function () {
            searchWords = input.value;
            opens = false;
            askSearch("SearchWords", searchWords);
        });

        // Keys anywhere in Search, ahead of the part with the focus
        // (SearchPanel.xaml.cs 23-53). With no modifier held, Up and Down
        // move the pick one, Page Up and Page Down five, and Enter opens
        // it, unless the focus is on the Esc chip, which then closes.
        frame.addEventListener("keydown", function (e) {
            if (e.isComposing || e.altKey || e.ctrlKey || e.shiftKey || e.metaKey) return;
            var delta = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : e.key === "PageUp" ? -5 : e.key === "PageDown" ? 5 : 0;
            if (delta) {
                e.preventDefault();
                move(delta);
            } else if (e.key === "Enter" && document.activeElement !== esc) {
                e.preventDefault();
                if (answered === searchSeq) open(picked);
                else opens = true;
            }
        }, true);

        // What the list does with the rest while it has the focus
        // (ListBox.cs 305-468). Home and End scroll it to its ends and
        // pick nothing, since no row takes the focus (ItemsControl.cs
        // 2331-2386 and 2457-2498). Shift with Page Up or Page Down scrolls
        // it a page (2227-2323). Space and an arrow with a modifier do
        // nothing.
        results.addEventListener("keydown", function (e) {
            if (e.defaultPrevented || e.target !== results || e.altKey || e.isComposing) return;
            if (e.key === "Home" || e.key === "End") {
                e.preventDefault();
                results.scrollTop = e.key === "Home" ? 0 : results.scrollHeight;
            } else if ((e.key === "PageUp" || e.key === "PageDown") && !e.ctrlKey && !e.metaKey) {
                e.preventDefault();
                results.scrollTop += (e.key === "PageUp" ? -1 : 1) * results.clientHeight;
            } else if (e.key === " " || e.key.indexOf("Arrow") === 0) {
                e.preventDefault();
            }
        });

        // A press takes the focus only where PadForge's does: in the query
        // box, and on the list off its rows, where the list's ScrollViewer
        // takes it. A row takes none, since it is not focusable
        // (SearchPanel.xaml 15), the Esc chip none on its press
        // (ClickBorder.cs 82-94), and the rest of the frame none. A left
        // press in the query box or on a scroll bar holds the pointer until
        // its release (TextEditorMouse.cs 251-254, Thumb.cs, RepeatButton.cs),
        // so that release opens no row.
        var held = false;
        function press(e) {
            held = e.button === 0 && e.target instanceof Element && (input.contains(e.target) || !!e.target.closest(".ui-scrollbar"));
        }
        document.addEventListener("mousedown", press, true);
        frame.addEventListener("mousedown", function (e) {
            if (input.contains(e.target)) return;
            if (e.button === 0 && results.contains(e.target) && !e.target.closest(".search-row")) return;
            e.preventDefault();
        });

        d.input = input;
        results.hidden = true;
        foot.classList.add("bare");
        // The box reads what shows as Search opens, and again when the page
        // connects anew, since the box then keeps no search for it.
        var placed = false;
        d.placed = function () {
            if (placed) return;
            placed = true;
            results.scrollTop = searchScroll;
        };
        if (Model && Model.onGraph) offGraph = Model.onGraph(function () { askSearch("SearchOpen", input.value); });
        fit();
        input.focus();
        input.select();
    }

    // Add a Controller (Views/AddControllerView.xaml 93-182,
    // AddControllerViewModel.cs, MainWindow.OpenAddController 6224-6241).
    // PadForge builds its view model each time it opens (BuildAddController,
    // 6286-6311): the full line while every slot is taken, Driven By with
    // the devices that can drive the new controller and Choose Later, and a
    // tile for each type, whose line says why it cannot be made when it
    // cannot. The box builds it on the root's OpenAddController and sends it
    // as the root's AddController, and the page draws it once it comes.
    // device is the InstanceGuid of the device the new controller takes,
    // absent or the empty Guid for none (2410-2411, 6264-6274). Opening it
    // closes the type bar and Search, and an Add a Controller already open
    // stays as it is (6230-6232). The focus goes to the first tile that can
    // be picked, else to the X (AddControllerView.FocusFirstChoice).
    function openAddController(opener, device) {
        closeTypeBar(false);
        if (dialog && dialog.kind === "add") return;
        var d = openDialog("add", W.AddController_Title, opener);
        // A Guid as .NET writes one, and not the empty Guid, all zeros.
        var guid = String(device || "");
        d.device = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(guid) && /[1-9a-f]/i.test(guid) ? guid : null;
        var frame = d.frame;
        var head = h("div", "addc-head");
        var titles = h("div", "addc-titles");
        titles.appendChild(h("h1", "addc-title", W.AddController_Title));
        titles.appendChild(h("div", "addc-sub", W.AddController_Subtitle));
        // Why no tile can be used while every slot is taken (114-117).
        d.full = h("div", "addc-full");
        d.full.hidden = true;
        titles.appendChild(d.full);
        head.appendChild(titles);
        var close = h("button", "ui-button quiet quiet-close");
        close.type = "button";
        close.title = W.Common_Close;
        close.setAttribute("aria-label", W.Common_Close);
        close.appendChild(Icons.line("close", 16, 1.8));
        close.addEventListener("click", function () { closeDialog(true); });
        head.appendChild(close);
        frame.appendChild(head);
        d.close = close;
        d.body = h("div", "addc-body");
        frame.appendChild(d.body);
        frame.appendChild(h("div", "addc-foot", W.AddController_Foot));
        close.focus();
        askAddController(d);
    }
    Shell.openAddController = openAddController;

    function askAddController(d) {
        var r = rootOf();
        d.old = r ? r.AddController : null;
        return invoke(r, "OpenAddController", { Device: d.device });
    }

    // The box's view model for the open dialog.
    function addControllerChanged() {
        var d = dialog;
        if (!d || d.kind !== "add") return;
        var r = rootOf(), vm = r && r.AddController;
        if (!vm || d.vm || vm === d.old) return;
        // As with the type bar, the first can be another page's, asked for in
        // the same moment. One for a device lists that device alone, before
        // Choose Later. A list without this dialog's device, and a list of one
        // where it asked for all, is asked for once more. After the dialog
        // has its list, any other is another page's.
        var own = d.device ? String(vm.SelectedDevice).toLowerCase() === d.device.toLowerCase() : (vm.Devices || []).length !== 2;
        if (!own && !d.again) {
            d.again = true;
            if (askAddController(d)) return;
        }
        d.vm = vm;
        d.selected = vm.SelectedDevice;
        drawAddController(d, vm);
    }

    // The stand-in for a battery's picture (Common/BatteryGlyphs.cs 31-38),
    // a glyph of Segoe MDL2 Assets, which cannot ship: Fluent's battery at
    // the same tenth, and its battery with a bolt for any charging level.
    function batterySymbol(glyph) {
        var c = glyph ? glyph.codePointAt(0) : 0;
        if (c >= 0xE850 && c <= 0xE859) return "Battery" + (c - 0xE850) + "24";
        if (c === 0xE83F) return "Battery1024";
        if ((c >= 0xE85A && c <= 0xE862) || c === 0xE83E || c === 0xEA93) return "BatteryCharge24";
        return null;
    }
    Shell.batterySymbol = batterySymbol;

    function drawAddController(d, vm) {
        d.full.textContent = vm.FullNotice || "";
        d.full.hidden = !vm.IsFull;
        d.body.textContent = "";
        // Driven By (130-143): a radio for each device, then Choose Later,
        // the first checked, in lines 24 apart and 8 below each other. A
        // check sets the device the new controller takes (DrivenBy_Checked,
        // AddControllerView.xaml.cs 36-40). A choice's words are its name,
        // then in the quiet color at 13 how it is linked and its battery,
        // the battery's picture before its level (14-21).
        if (vm.ShowsDrivenBy) {
            var section = h("div", "addc-section");
            section.appendChild(h("div", "section-title", W.AddController_DrivenBy));
            var group = h("div", "addc-driven");
            group.setAttribute("role", "radiogroup");
            group.setAttribute("aria-label", W.AddController_DrivenBy);
            (vm.Devices || []).forEach(function (c) {
                var label = h("label", "ui-radio addc-choice");
                var radio = h("input");
                radio.type = "radio";
                radio.name = "addc-driven";
                radio.checked = !!c.IsChecked;
                radio.setAttribute("aria-label", c.AccessibleName || c.Name || "");
                radio.addEventListener("change", function () {
                    if (!radio.checked) return;
                    d.selected = c.Device;
                    if (Model && Shell.link) Model.set(vm, "SelectedDevice", c.Device);
                });
                label.appendChild(radio);
                label.appendChild(h("span", "ui-radio-ring"));
                var text = h("span", "ui-radio-text addc-choice-text");
                text.setAttribute("aria-hidden", "true");
                text.appendChild(document.createTextNode(c.Name || ""));
                if (c.LineLead) text.appendChild(h("span", "addc-choice-line", c.LineLead));
                var sym = batterySymbol(c.BatteryGlyph);
                if (sym) {
                    var pic = h("span", "addc-choice-line addc-choice-glyph");
                    pic.appendChild(UI.symbol(sym, 13));
                    text.appendChild(pic);
                    text.appendChild(h("span", "addc-choice-line", c.BatteryGap || " "));
                }
                if (c.LineBattery) text.appendChild(h("span", "addc-choice-line addc-choice-level", c.LineBattery));
                if (c.LineTail) text.appendChild(h("span", "addc-choice-line", c.LineTail));
                label.appendChild(text);
                group.appendChild(label);
            });
            section.appendChild(group);
            d.body.appendChild(section);
        }
        [["common", W.AddController_Common, vm.Common], ["more", W.AddController_MoreOutputs, vm.More]].forEach(function (s) {
            var section = h("div", "addc-section");
            section.appendChild(h("div", "section-title", s[1]));
            var tiles = h("div", "addc-tiles " + s[0]);
            (s[2] || []).forEach(function (c) { tiles.appendChild(tile(d, c, s[0] === "common")); });
            section.appendChild(tiles);
            d.body.appendChild(section);
        });
        UI.upgrade(d.body);
        (d.frame.querySelector(".type-tile.available") || d.close).focus();
    }

    // A type's tile (AddControllerView.xaml 23-90): its icon, name and line,
    // and its tooltip. One that cannot be made dims its icon
    // and name, its cursor is No, and it takes no click (52-55). A click
    // runs CreateController with the device Driven By holds
    // (MainWindow.xaml.cs 2410-2411), and the box opens the new controller's
    // page (6275-6280), whose first control takes the focus when the tile
    // was chosen from the keyboard.
    function tile(d, c, big) {
        var b = h("button", "type-tile " + (c.IsAvailable ? "available" : "unavailable"));
        b.type = "button";
        b.title = c.ToolTip || "";
        var icon = h("div", "tile-icon");
        icon.appendChild(Icons.type(typeOf(c.Type), big ? 28 : 22));
        b.appendChild(icon);
        b.appendChild(h("div", "tile-name", c.Name || ""));
        b.appendChild(h("div", "tile-line", c.Line || ""));
        // Named by its type, with its line read after the name (32-33 and
        // 65-66).
        b.setAttribute("aria-label", c.Name || "");
        b.setAttribute("aria-description", c.Line || "");
        if (!c.IsAvailable) b.setAttribute("aria-disabled", "true");
        b.addEventListener("click", function () {
            if (!c.IsAvailable) return;
            var fromKeyboard = keyLast;
            var device = d.selected || null;
            closeDialog(false);
            if (invoke(rootOf(), "CreateController", { Type: c.Type, Device: device })) expectMove(fromKeyboard);
        });
        return b;
    }

    // Read Your Recording (Views/RecordingReviewView.xaml, MainWindow.xaml
    // 475-482): the review of a finished problem recording, which the box
    // holds as the main view model's RecordingReview while it is open
    // (MainWindow.ProblemRecording.cs 301-363). It opens in the dialog frame
    // at most 1100 wide when the box opens a review, and closes when the
    // box's review closes. Escape and the X ask the box to close it
    // (ShellDialog.cs 107-112, MainWindow.ProblemRecording.cs 102-103 and
    // 358-363), which waits while a save runs (RecordingReviewModel.cs
    // 428-435). Save and Post (187-189) saves as Save... does, and the box
    // then copies the summary and hands this page PadForge's page where
    // reports go, a new discussion whose address carries no report text,
    // which opens in a new tab. The line under the buttons (192-193) comes
    // in the box's words, since the file arrives as this browser's download
    // where PadForge shows it in Explorer (PlatformWords.cs). The footnote
    // (197-198) is left out: it tells of Windows' save box, Downloads and
    // Explorer, and the box hands the file to the browser.

    // A line's height in the part shown: 13 pixel words at Segoe UI's line
    // spacing of 1.33, and 1 above and below (RecordingReviewView.xaml
    // 141 and 158).
    var REVIEW_LINE = 13 * 1.33 + 2;
    // The lines the list keeps read past each end of what it shows, and
    // the lines one read asks for.
    var REVIEW_AHEAD = 40, REVIEW_READ = 200;
    // PadForge's list scrolls by lines (ScrollViewer.CanContentScroll,
    // RecordingReviewView.xaml 135): the line at its top stands whole, a
    // wheel notch moves it SystemParameters.WheelScrollLines lines, 3 by
    // default, and its bar spans the lines however many there are. The
    // page's bar spans the lines' height held under REVIEW_MOST pixels,
    // since Firefox lays out no box taller than about 17.9 million (Mozilla
    // bug 1686928), and the line at the top follows the bar's share of its
    // range. Chromium's wheel notch is 100 pixels, and Firefox's counts 3
    // lines.
    var REVIEW_MOST = 15e6, REVIEW_WHEEL = 3, REVIEW_NOTCH = 100;

    function reviewChanged(opener) {
        var r = rootOf(), vm = r && r.Main ? r.Main.RecordingReview : null;
        if (!vm) {
            if (dialog && dialog.kind === "review") closeDialog(true);
            return;
        }
        if (dialog && dialog.kind === "review" && dialog.vm === vm) return;
        openReview(vm, opener);
    }

    function closeReview() {
        var d = dialog;
        if (d && d.kind === "review") invoke(d.vm, "Close_Click", null);
    }

    function openReview(vm, opener) {
        var Kit = global.BoxPadKit;
        var d = openDialog("review", W.Review_Title, opener || document.activeElement);
        d.vm = vm;
        var src = Kit ? new Kit.Source() : null;
        var frame = d.frame;

        // The head (67-93): the title and when it ran and why it stopped,
        // the lead and the X.
        var head = h("div", "rv-head");
        var titles = h("div", "rv-titles");
        var line1 = h("div", "rv-titleline");
        line1.appendChild(h("h1", "rv-title", W.Review_Title));
        var span = h("span", "rv-span");
        line1.appendChild(span);
        titles.appendChild(line1);
        titles.appendChild(h("div", "rv-lead", W.Review_Lead));
        head.appendChild(titles);
        var close = h("button", "ui-button quiet quiet-close");
        close.type = "button";
        close.title = W.Common_Close;
        close.setAttribute("aria-label", W.Common_Close);
        close.appendChild(Icons.line("close", 16, 1.8));
        close.addEventListener("click", closeReview);
        head.appendChild(close);
        frame.appendChild(head);

        // The parts and the part shown (95-167).
        var body = h("div", "rv-body");
        var left = h("div", "rv-left");
        // pad-kit marks the list the kit's switch styles draw under
        // (pad-kit.css, .switch-check-box).
        var list = h("div", "rv-parts pad-kit");
        list.setAttribute("role", "list");
        list.setAttribute("aria-label", W.Review_Title);
        left.appendChild(list);
        var sizes = h("div", "rv-sizes");
        left.appendChild(sizes);
        var scrub = h("div", "rv-scrub");
        scrub.setAttribute("aria-live", "polite");
        left.appendChild(scrub);
        body.appendChild(left);

        var panel = h("div", "rv-panel");
        var heading = h("h2", "rv-heading");
        panel.appendChild(heading);
        var partSizes = h("div", "rv-partsizes");
        panel.appendChild(partSizes);
        var empty = h("div", "rv-empty", W.Review_Empty);
        panel.appendChild(empty);
        var scroller = h("div", "rv-lines");
        scroller.setAttribute("data-ui", "ScrollViewer");
        scroller.setAttribute("role", "list");
        scroller.tabIndex = 0;
        var sizer = h("div", "rv-lines-size");
        scroller.appendChild(sizer);
        panel.appendChild(scroller);
        body.appendChild(panel);
        frame.appendChild(body);

        // Delete at the start, Copy Summary, Save... and Save and Post at the
        // end (169-191), then the line on Save and Post (192-193) and the
        // status line (194-196).
        var buttons = h("div", "rv-buttons");
        var del = h("button", "ui-button rv-button", W.Review_Delete);
        del.type = "button";
        del.addEventListener("click", function () { invoke(vm, "Delete_Click", null); });
        buttons.appendChild(del);
        var end = h("div", "rv-end");
        var copy = h("button", "ui-button rv-button");
        copy.type = "button";
        copy.setAttribute("aria-label", W.Review_CopySummary);
        copy.addEventListener("click", function () { invoke(vm, "CopySummary_Click", null); });
        end.appendChild(copy);
        var save = h("button", "ui-button rv-button rv-save", W.Review_Save);
        save.type = "button";
        save.addEventListener("click", function () { invoke(vm, "Save_Click", null); });
        end.appendChild(save);
        var post = h("button", "ui-button rv-button rv-post", W.Review_SaveAndPost);
        post.type = "button";
        post.addEventListener("click", function () { invoke(vm, "SaveAndPost_Click", null); });
        end.appendChild(post);
        buttons.appendChild(end);
        frame.appendChild(buttons);
        frame.appendChild(h("div", "rv-post-line", W.Review_SaveAndPost_Line));
        var status = h("div", "rv-status");
        status.setAttribute("aria-live", "polite");
        frame.appendChild(status);

        // A part's row (21-63): its switch, then its name and size as a
        // button that shows it, raised while it is the part shown. The
        // switch is named by the part's name, and the button by its Show
        // words (33 and 37).
        var rows = (vm.Parts || []).filter(Boolean).map(function (row) {
            var el = h("div", "rv-part");
            el.setAttribute("role", "listitem");
            var sw = Kit && src ? Kit.switchCheck(src, row, "Keep", row.Name || "") : h("span");
            el.appendChild(sw);
            var show = h("button", "rv-show");
            show.type = "button";
            show.setAttribute("aria-label", row.ShowName || "");
            show.appendChild(h("span", "rv-show-name", row.Name || ""));
            var size = h("span", "rv-show-size");
            show.appendChild(size);
            show.addEventListener("click", function () {
                invoke(row, "ShowPart_Click", null);
                // ScrollIntoView of the first line (RecordingReviewView.xaml.cs 52).
                scroller.scrollTop = 0;
            });
            el.appendChild(show);
            list.appendChild(el);
            function update() {
                el.classList.toggle("selected", !!row.IsSelected);
                size.textContent = row.SizeText || "";
                if (sw.setEnabled) sw.setEnabled(row.IsRecorded !== false);
            }
            if (src) src.watch(row, ["IsSelected", "SizeText", "IsRecorded"], update);
            update();
            return sw;
        });

        // The lines of the part shown (132-164), read from the box as the
        // list shows them: PadForge's list asks the review's line list only
        // for the lines it shows (RecordingReview.cs 334-335).
        var lines = { shown: null, total: 0, read: {}, asked: null, widest: 0, top: 0, setAt: 0 };
        // The line the text search found, or none at -1.
        var foundLine = -1;
        function shownId() { return vm.Shown && vm.Shown.$id !== undefined ? vm.Shown.$id : null; }
        // The whole lines the list shows, the last line that can stand at
        // its top, and the bar's range in pixels.
        function fits() { return Math.max(1, Math.floor(scroller.clientHeight / REVIEW_LINE)); }
        function lastTop() { return Math.max(0, lines.total - fits()); }
        function range() { return Math.max(0, scroller.scrollHeight - scroller.clientHeight); }
        // The line at the top for a place of the bar.
        function lineAt(px) {
            var last = lastTop(), room = range();
            return last > 0 && room > 0 ? Math.min(last, Math.max(0, Math.round(px / room * last))) : 0;
        }
        // Puts line n at the top, and the bar where that line stands.
        function toLine(n) {
            var last = lastTop(), room = range();
            lines.top = Math.max(0, Math.min(last, n));
            scroller.scrollTop = last > 0 ? lines.top / last * room : 0;
            lines.setAt = scroller.scrollTop;
            drawLines();
        }
        // The theme's focus visual on the line the search found (wpf
        // Aero2.NormalColor.xaml, ListBoxItem's FocusVisualStyle).
        function focusMark() {
            var ns = "http://www.w3.org/2000/svg";
            var mark = document.createElementNS(ns, "svg");
            mark.setAttribute("class", "rv-line-focus");
            mark.setAttribute("aria-hidden", "true");
            mark.appendChild(document.createElementNS(ns, "rect"));
            return mark;
        }
        function dropFound() {
            if (foundLine < 0) return;
            foundLine = -1;
            var row = sizer.querySelector(".rv-line.found");
            if (!row) return;
            row.classList.remove("found");
            row.removeChild(row.querySelector(".rv-line-focus"));
        }
        function want() {
            var first = lines.top;
            var count = fits() + 1;
            var from = Math.max(0, first - REVIEW_AHEAD), to = Math.min(lines.total, first + count + REVIEW_AHEAD);
            for (var i = from; i < to; i++) {
                if (!lines.read[i]) return i;
            }
            return -1;
        }
        function ask(from) {
            var key = lines.shown + ":" + from;
            if (lines.asked === key) return;
            lines.asked = key;
            invoke(vm, "ShownLines_Read", { From: from, Count: REVIEW_READ });
        }
        function drawLines() {
            sizer.textContent = "";
            sizer.style.height = Math.min(lines.total * REVIEW_LINE, REVIEW_MOST) + "px";
            lines.top = Math.min(lines.top, lastTop());
            var first = lines.top;
            var count = fits() + 1;
            for (var i = first; i < Math.min(lines.total, first + count); i++) {
                var l = lines.read[i];
                if (!l) continue;
                var row = h("div", "rv-line");
                row.setAttribute("role", "listitem");
                row.style.top = (scroller.scrollTop + (i - first) * REVIEW_LINE) + "px";
                row.appendChild(h("span", "rv-line-text", l[0]));
                if (l[1]) row.appendChild(h("span", "rv-line-percent", l[1]));
                sizer.appendChild(row);
                lines.widest = Math.max(lines.widest, row.offsetWidth);
                if (i === foundLine) {
                    row.classList.add("found");
                    row.appendChild(focusMark());
                }
            }
            // The list's width is its widest line drawn so far, as a
            // virtualizing panel measures only the lines it shows.
            sizer.style.width = lines.widest + "px";
            var from = want();
            if (from >= 0) ask(from);
        }
        function shownChanged() {
            var id = shownId();
            if (id === lines.shown) return;
            lines = { shown: id, total: 0, read: {}, asked: null, widest: 0, top: 0, setAt: 0 };
            search.reset();
            answered = null;
            foundLine = -1;
            scroller.scrollTop = 0;
            scroller.scrollLeft = 0;
            sizer.textContent = "";
            sizer.style.height = "0";
            // A part with no lines answers with none.
            if (id !== null) ask(0);
        }
        // A move of the bar, by a drag, a key or a page's own scroll, takes
        // the line at the bar's place to the top. The bar a line's own move
        // set keeps its line, since a long part has more lines than the bar
        // has pixels.
        scroller.addEventListener("scroll", function () {
            if (Math.abs(scroller.scrollTop - lines.setAt) >= 1) {
                lines.top = lineAt(scroller.scrollTop);
                lines.setAt = scroller.scrollTop;
            }
            drawLines();
        });
        // The wheel moves the lines 3 a notch. A pad's small moves add up to
        // a line at a time. Ctrl and the wheel zoom, and a sideways move
        // scrolls the long lines, as the browser does.
        var wheelLeft = 0;
        scroller.addEventListener("wheel", function (e) {
            if (e.ctrlKey || !lines.total || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
            e.preventDefault();
            wheelLeft += e.deltaMode === 1 ? e.deltaY
                : e.deltaMode === 2 ? e.deltaY * fits()
                : e.deltaY * REVIEW_WHEEL / REVIEW_NOTCH;
            var step = wheelLeft < 0 ? Math.ceil(wheelLeft) : Math.floor(wheelLeft);
            if (!step) return;
            wheelLeft -= step;
            toLine(lines.top + step);
        }, { passive: false });
        // The letters typed find a line, as a ListBox's text search does
        // (controls.js, textSearch). The page holds only the lines near the
        // ones it shows, so the box looks through the part. A line in view
        // stays where it is. One over the view comes to its top and one
        // under it to its foot (wpf VirtualizingStackPanel.cs,
        // MakeVisibleLogicalHelper).
        var answered = null, finds = 0;
        // Line n takes the focus mark, which only shows while the list has
        // the focus, and comes into view.
        function showLine(n) {
            foundLine = document.activeElement === scroller ? n : -1;
            toLine(n < lines.top ? n : Math.max(lines.top, n - fits() + 1));
        }
        var search = UI.textSearch(null, null, showLine, function (start, next, prior, done) {
            answered = done;
            if (invoke(vm, "ShownLines_Find", { From: start, Next: next, Prior: prior, Ask: ++finds })) return;
            answered = null;
            done(-1, false);
        });
        scroller.addEventListener("blur", dropFound);
        // A press on a line gives that line the focus, with no mark.
        scroller.addEventListener("mousedown", function (e) {
            if (e.target.closest(".rv-line")) dropFound();
        });
        scroller.addEventListener("keydown", function (e) {
            if (e.isComposing || e.metaKey || !lines.total || e.target !== scroller || e.ctrlKey !== e.altKey) return;
            if (e.key === "Backspace") {
                search.back();
                return;
            }
            if (Array.from(e.key).length !== 1 || (e.key === " " && (e.shiftKey || e.ctrlKey || !search.typing()))) return;
            e.preventDefault();
            search.type(e.key, e);
        });
        // The keys move the lines as a ListBox's do: a line, a page, the
        // first and the last. A line the search found has the focus in
        // PadForge's list, so the keys go on from it: to the line beside it,
        // to the end of the page in view and then a page on, or to the
        // part's ends (wpf ItemsControl.cs, NavigateByLine, NavigateByPage).
        function fromFound(key) {
            var last = lines.total - 1, edge;
            showLine(foundLine);
            if (key === "ArrowUp") return foundLine - 1;
            if (key === "ArrowDown") return foundLine + 1;
            if (key === "Home") return 0;
            if (key === "End") return last;
            if (key === "PageUp") return foundLine > lines.top ? lines.top : foundLine - fits();
            edge = Math.min(last, lines.top + fits() - 1);
            return foundLine < edge ? edge : foundLine + fits();
        }
        function move(key) {
            if (foundLine >= 0) {
                showLine(Math.max(0, Math.min(lines.total - 1, fromFound(key))));
                return;
            }
            toLine(key === "ArrowDown" ? lines.top + 1 : key === "ArrowUp" ? lines.top - 1
                : key === "PageDown" ? lines.top + fits() : key === "PageUp" ? lines.top - fits()
                : key === "Home" ? 0 : lastTop());
        }
        scroller.addEventListener("keydown", function (e) {
            if (e.altKey || e.ctrlKey || e.metaKey || !lines.total) return;
            if (["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End"].indexOf(e.key) < 0) return;
            e.preventDefault();
            search.turn(function () { move(e.key); });
        });
        d.review = {
            lines: function (m) {
                if (m.id !== vm.$id || m.shown !== lines.shown) return;
                lines.total = m.total | 0;
                (m.lines || []).forEach(function (l, i) { lines.read[(m.from | 0) + i] = l; });
                lines.asked = null;
                drawLines();
            },
            found: function (m) {
                if (m.id !== vm.$id || m.shown !== lines.shown || m.ask !== finds || !answered) return;
                var done = answered;
                answered = null;
                done(m.at, m.used === true);
            }
        };

        function update() {
            span.textContent = vm.SpanText || "";
            sizes.textContent = vm.SizesText || "";
            scrub.textContent = vm.ScrubText || "";
            scrub.classList.toggle("failed", !!vm.CheckFailed);
            heading.textContent = vm.ShownHeading || "";
            partSizes.textContent = vm.ShownSizes || "";
            empty.hidden = !vm.ShownEmpty;
            del.disabled = vm.CanDelete === false;
            copy.textContent = vm.CopyWords || W.Review_CopySummary;
            save.disabled = vm.CanSave !== true;
            post.disabled = vm.CanSave !== true;
            status.textContent = vm.Status || "";
            status.hidden = !vm.Status;
            shownChanged();
        }
        if (src) src.watch(vm, ["SpanText", "SizesText", "ScrubText", "CheckFailed", "Shown", "ShownHeading", "ShownSizes",
            "ShownEmpty", "CanDelete", "CopyWords", "CanSave", "Status"], update);
        update();
        d.closed = function () { if (src) src.close(); };
        UI.upgrade(frame);
        // The first part's switch takes the focus, or the X when there is
        // none (RecordingReviewView.xaml.cs 25-31).
        var first = rows.length ? rows[0].querySelector("input") : null;
        (first && !first.disabled ? first : close).focus();
    }

    // Start

    function start() {
        // The words of the window's own parts, by their keys above.
        var worded = document.querySelectorAll("[data-word]");
        for (var i = 0; i < worded.length; i++) worded[i].textContent = W[worded[i].getAttribute("data-word")] || "";
        var search = $("tb-search");
        search.querySelector(".tb-search-text").textContent = W.Search_Placeholder;
        search.setAttribute("aria-label", W.Search_Placeholder);
        // The shortcut in the language's own Ctrl (MainWindow.xaml.cs 6132).
        search.querySelector(".key-chip").textContent = W.Key_Control + " K";
        buildPane();
        buildPill();
        buildFullScreen();
        // Add Controller's plus: PlusLineGeometry at 12 with a 1.6 stroke
        // (MainWindow.xaml.cs 4759-4772).
        $("add-controller").querySelector(".add-plus").appendChild(Icons.shape(Icons.LINES.plus, 12, { stroke: 1.6, cls: "line-shape" }));
        // The pane's list scrolls in a DynamicScrollViewer (Shell.xaml 185).
        document.querySelector("#pane .pane-list").setAttribute("data-ui", "DynamicScrollViewer");
        UI.upgrade(document.body);
        search.addEventListener("click", openSearch);
        takeDeviceDrops();
        pressAfterDrag();
        $("add-controller").addEventListener("click", function (e) {
            e.preventDefault();
            openAddController($("add-controller"));
            resend();
        });
        // A sidebar item's plain click is a move for a person (go), and one
        // on the item of the page that shows sends its tag again (resend).
        Array.prototype.forEach.call(document.querySelectorAll("#pane .nav-item"), function (a) {
            a.addEventListener("click", function (e) {
                if (e.button !== 0 || e.ctrlKey || e.shiftKey || e.altKey || e.metaKey) return;
                if (a.getAttribute("href") === location.hash) resend();
                else activated = true;
            });
        });
        window.addEventListener("hashchange", route);
        // The window's move, size change and deactivation close the type
        // bar (MainWindow.xaml.cs 331-334).
        window.addEventListener("resize", function () { closeTypeBar(false); closeSwitcher(false); });
        window.addEventListener("blur", function () { closeTypeBar(false); closeSwitcher(false); });
        // PadForge has one window, whose page is the one its sidebar shows.
        // A box can have several pages open, so the page in front tells the
        // box which page shows again when it comes to the front, and the box
        // keeps that page's parts current (MainWindow.xaml.cs 6990-6994).
        // Ahead of the tag, which a page sends only while it is shown.
        ["focus", "pageshow"].forEach(function (name) { window.addEventListener(name, tellHidden); });
        document.addEventListener("visibilitychange", tellHidden);
        window.addEventListener("focus", tellCurrent);
        document.addEventListener("visibilitychange", function () {
            asked = 0;
            if (document.visibilityState === "visible") tellCurrent();
            speak();
        });
        ["focus", "pageshow", "online"].forEach(function (name) { window.addEventListener(name, speak); });
        setInterval(speak, 10000);
        watchLive();
        render();
        route();
        if (Model && Model.onGraph) Model.onGraph(onGraph);
        connect();
    }

    global.BoxShell = Shell;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else setTimeout(start, 0);
})(window);
