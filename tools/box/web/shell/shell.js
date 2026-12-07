// The page's shell: PadForge's window (bb59658c8) around the pages,
// from PadForge.App/MainWindow.xaml, MainWindow.xaml.cs and
// Resources/Shell.xaml. It draws the title bar's Search, the pane with its
// pages, the controller's pill, Add Controller and the engine's block, and
// it keeps the box's state: the socket (/ws), the identities
// (/api/profiles) and the switch between them (POST /api/identity). Its
// global is BoxShell. Each page registers itself from its own file under
// pages/ with BoxShell.page(name, page), and the address's hash picks the
// page that shows. The access code came with the address once, and the
// cookie it set carries it from then on.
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

    Shell.$ = $;
    Shell.h = h;

    // The box set its cookie when the page loaded with ?code=, so the code
    // leaves the address bar. The hash stays.
    if (/[?&]code=/.test(location.search)) history.replaceState(null, "", "/" + location.hash);

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key), and the box's own where PadForge has none.
    var W = Shell.words = {
        Common_Disabled: "Disabled",                   // 76
        Common_Idle: "Idle",                           // 99
        Common_Offline: "Offline",                     // 101
        Common_Close: "Close",                         // 4674
        ControllerType: {                              // 130-136
            xbox: "Xbox", playstation: "PlayStation", nintendo: "Nintendo", extended: "Extended",
            keyboardmouse: "Keyboard + Mouse", midi: "MIDI", vr: "VR"
        },
        Main_AddController: "Add Controller",          // 142
        AddController_Title: "Add a Controller",       // 143
        AddController_Common: "Common",                // 148
        AddController_MoreOutputs: "More Outputs",     // 149
        AddController_Line: {                          // 150-156
            xbox: "The layout most PC games expect.",
            playstation: "For games with PlayStation prompts, touchpad and lightbar.",
            nintendo: "Switch button layout, for games and emulators that expect it.",
            keyboardmouse: "Keys, cursor and scroll from a pad.",
            extended: "Wheels, flight sticks and custom layouts.",
            midi: "Notes and control changes for music software.",
            vr: "Virtual VR controllers through SteamVR."
        },
        AddController_Foot: "To change the type later, click the type chip on the controller. It takes one click.", // 157
        Search_Placeholder: "Search settings, devices and profiles", // 163, MainWindow.xaml 100 and 108, SearchPanel.xaml 107 and 124
        Search_Title: "Search",                        // 164
        Search_Results: "Results",                     // 165
        Search_Key_Up: "Up",                           // 166
        Search_Key_Down: "Down",                       // 167
        Search_Hint_Move_Format: "{0} {1} to move",    // 168
        Search_Hint_Open_Format: "{0} to open",        // 169
        Search_Hint_Anywhere_Format: "{0} from anywhere", // 170
        Search_Group_Pages: "Pages",                   // 171
        Search_Group_Actions: "Actions",               // 172
        Search_WhereSeparator: ", ",                   // 176
        Main_EngineStopped: "Engine stopped",          // 186
        Main_AwaitingDevices: "Awaiting devices",      // 187
        Main_VcFailed: "Virtual controller failed",    // 188
        Main_Active: "Forging",                        // 189
        Main_Initializing: "Initializing",             // 190
        Home_Title: "Home",                            // 332
        Home_Controllers: "Controllers",               // SearchService.cs 568
        Home_Device_Sending: "Sending input now",      // 350
        Engine_Forging: "Forging",                     // 427
        Shell_Foot_Live_Format: "Live: {0} of {1}",    // 428
        Dashboard_StatusCold: "Cold",                  // 436
        Extras_Title: "Extras",                        // 438
        Dashboard_NoDevice: "No device",               // 1085
        Settings_Title: "Settings",                    // 1088
        About_Title: "About",                          // 1429
        Devices_Title: "Devices",                      // 1754
        Profiles_Title: "Profiles",                    // 3559
        Dashboard_PollingHz_Format: "{0} Hz",          // 3665, "{0:F0} Hz"
        Dashboard_PollingDash: "–",               // 3666
        Key_Enter: "Enter",                            // 3904
        Key_Escape: "Esc",                             // 3910
        Key_Control: "Ctrl",                           // MainWindow.xaml.cs 6132

        // The box's own. Search reaches the box's pages, its controller,
        // the controller plugged into it and every identity it offers,
        // which the Preset picker calls presets.
        Search_Group_Presets: "Presets",
        Search_NoResults_Format: "Nothing matches “{0}”.",
        AddController_Subtitle: "Pick what the host should see. The box runs one controller, and a click switches it to that type.",
        AddController_NoIdentity: "The box has no {0} identity yet.",
        Switch_Refused: "The box refused the switch: ",
        // What the host has done with the box's controller, in the words of
        // the box's status (Box.cs, HostState).
        Host: {
            off: "Off", starting: "Starting", waiting: "Waiting for the host", connected: "Connected",
            reset: "Reset by the host", configured: "Ready", suspended: "Suspended", disconnected: "Unplugged"
        }
    };

    function format(f) {
        var args = arguments;
        return f.replace(/\{(\d+)\}/g, function (m, i) { return args[+i + 1]; });
    }
    Shell.format = format;

    // Events: "status", "input" and "output" as the socket brings them,
    // "profiles" when the identities load, "pending" when a switch is asked
    // for or ends, and "link" when the socket opens or closes. on() returns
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
    Shell.emit = emit;

    // The box's state

    Shell.status = null;   // the last status message
    Shell.profiles = [];   // the identities the box offers
    Shell.link = false;    // the socket is open
    Shell.pending = null;  // the identity a switch was asked for

    // The box runs one controller. Its state in PadForge's terms, from the
    // status the box sends:
    //   on (IsEnabled): an identity is chosen and not stopped
    //   being made (IsInitializing): the identity is switching or starting
    //   failed (IsCreateFailed): the identity failed to start
    //   devices (MappedDeviceCount): the controller plugged into the box
    //   the engine runs: the page's socket to the box is open
    //   the virtual controller is up (IsVirtualControllerConnected): the
    //     identity runs and the host has configured it
    // Heat and the state word follow SlotSummary (DashboardViewModel.cs
    // 2203-2241), and the flame's tooltip the pill's chain
    // (MainWindow.xaml.cs 4237-4288). Two words are the box's: Offline
    // where PadForge says the engine stopped, since the page cannot tell a
    // stopped box from a lost link, and the host's own state where PadForge
    // says it awaits devices. With one controller, the engine is idle
    // exactly when that controller is not forging, so the pill's Idle
    // branch (4278-4284) never shows.
    function slotOf(s, link) {
        var id = s && s.identity;
        var host = (s && s.host) || {};
        var on = !!id && id.state !== "stopped";
        var making = on && (id.state === "switching" || id.state === "starting");
        var failed = on && id.state === "failed";
        var devices = s && s.pad ? 1 : 0;
        var up = on && id.state === "running" && host.state === "configured";
        var hostWord = W.Host[host.state] || host.state || W.Main_AwaitingDevices;
        return {
            type: id ? (id.slotType || id.category || "") : "",
            name: id ? id.name : "",
            on: on,
            making: making,
            heat: !on ? "Cold" : making ? "Forging" : devices === 0 ? "Cold" : !link || !up ? "Waiting" : "Forging",
            word: !on ? W.Common_Disabled : making ? W.Main_Initializing : failed ? W.Main_VcFailed
                : devices === 0 ? W.Dashboard_StatusCold : !link ? W.Common_Offline : !up ? hostWord : W.Main_Active,
            tip: !on ? W.Common_Disabled : making ? W.Main_Initializing : devices === 0 ? W.Dashboard_NoDevice
                : !link ? W.Common_Offline : failed ? W.Main_VcFailed : !up ? hostWord : W.Main_Active
        };
    }
    Shell.slot = function () { return slotOf(Shell.status, Shell.link); };

    // The engine's block (InputService.cs 4199-4209, DashboardViewModel.Home.cs
    // 63-92): Running while a created and enabled slot has a device online,
    // whatever its virtual controller is doing, Idle otherwise
    // (InputService.cs 3856), and Stopped while the page has no link, which
    // it calls Offline. For the box, Running means an identity is on and a
    // controller is plugged in. The rate is the engine's polling rate, the
    // passes a second the box's reader ran in the last second it measured,
    // which the box gives under the same rule (Box.cs, StatusJson).
    function engineOf(slot, s, link) {
        var key = !link ? "Stopped" : slot.on && s && s.pad ? "Running" : "Idle";
        var rate = link && s && s.engine && s.engine.pollingFrequency > 0 ? s.engine.pollingFrequency : 0;
        return {
            key: key,
            word: key === "Running" ? W.Engine_Forging : key === "Idle" ? W.Common_Idle : W.Common_Offline,
            live: format(W.Shell_Foot_Live_Format, slot.heat === "Forging" ? 1 : 0, 1),
            rate: rate
        };
    }

    // The socket

    function setLink(up) {
        Shell.link = up;
        render();
        emit("link", up);
    }

    // PadForge's state comes over the same socket. The box's graph and
    // change messages go to the model (data/model.js), and the model's set
    // and invoke messages go out on the socket while it is open. A model
    // running on a fixture is left alone.
    var Model = global.padforge && global.padforge.model;
    var toModel = !!Model && !Model.fixture;

    function connect() {
        var proto = location.protocol === "https:" ? "wss:" : "ws:";
        var ws = new WebSocket(proto + "//" + location.host + "/ws");
        ws.onopen = function () {
            if (toModel) Model.connect(function (msg) { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); });
            setLink(true);
        };
        ws.onmessage = function (ev) {
            var m;
            try { m = JSON.parse(ev.data); } catch (e) { return; }
            if (m.op === "graph" || m.op === "change") { if (toModel) Model.receive(m); }
            else if (m.type === "status") onStatus(m);
            else if (m.type === "input" || m.type === "output") emit(m.type, m);
        };
        ws.onclose = function () {
            if (toModel) Model.connect(null);
            setLink(false);
            setTimeout(connect, 2000);
        };
        ws.onerror = function () { try { ws.close(); } catch (e) { } };
    }

    var lastEvent = null;

    function onStatus(s) {
        Shell.status = s;
        var id = s.identity;
        if (Shell.pending && id && id.id === Shell.pending && id.state === "running") {
            Shell.pending = null;
            emit("pending", null);
        }
        // A new event from the host shows on the message line.
        var ev = s.host && s.host.event;
        if (ev && lastEvent !== null && ev !== lastEvent) Shell.message(ev);
        lastEvent = ev || "";
        render();
        emit("status", s);
    }

    // The identities

    function loadProfiles() {
        fetch("/api/profiles", { credentials: "same-origin" }).then(function (r) {
            if (!r.ok) throw new Error("status " + r.status);
            return r.json();
        }).then(function (list) {
            Shell.profiles = list;
            emit("profiles", list);
        }).catch(function () { setTimeout(loadProfiles, 3000); });
    }

    // Asks the box to present the identity id. The pick stays pending until
    // the status says it runs.
    Shell.choose = function (id) {
        var cur = Shell.status && Shell.status.identity;
        if (!id || (cur && cur.id === id && cur.state === "running")) return;
        Shell.pending = id;
        emit("pending", id);
        fetch("/api/identity", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: id })
        }).then(function (r) {
            if (!r.ok) throw new Error("status " + r.status);
        }).catch(function (e) {
            Shell.pending = null;
            emit("pending", null);
            Shell.message(W.Switch_Refused + e.message, true);
        });
    };

    // The identities of one slot type, in the box's order. Without the
    // type in the list, every identity.
    Shell.presetsOf = function (type) {
        var typed = Shell.profiles.some(function (p) { return p.slotType; });
        return Shell.profiles.filter(function (p) { return !typed || !type || p.slotType === type; });
    };

    // The message line (MainWindow.xaml 407-440, MainWindow.SweepStatusMessage):
    // a plain message fades and clears after about five seconds, and one
    // that reports a failure stays until the next.
    var msgTimer = null;
    Shell.message = function (text, failure) {
        var m = $("message-line");
        clearTimeout(msgTimer);
        m.classList.remove("fading");
        m.textContent = text || "";
        m.hidden = !text;
        if (text && !failure) {
            msgTimer = setTimeout(function () {
                m.classList.add("fading");
                msgTimer = setTimeout(function () { m.hidden = true; m.classList.remove("fading"); }, 400);
            }, 5000);
        }
    };

    // The pane

    function render() {
        var slot = slotOf(Shell.status, Shell.link);
        renderSlot(slot);
        renderEngine(slot);
    }

    // The controller's pill (MainWindow.xaml.cs 4176-4595): the flame,
    // the number, the type chip, #1 and the identity's name. The flame
    // says the state and takes no click, since the box cannot turn its
    // controller off. The type chip opens Add a Controller, where a click
    // changes the type, as PadForge's chip does.
    var shownPill = "";

    function renderSlot(slot) {
        var list = $("slot-list");
        var lit = slot.heat === "Forging", cooling = slot.heat === "Waiting";
        var key = [slot.type, slot.name, slot.heat, slot.making, slot.tip].join("|");
        var pill = list.querySelector(".slot-pill");
        if (key !== shownPill || !pill) {
            shownPill = key;
            list.textContent = "";
            var entry = h("div", "slot-entry");
            pill = h("div", "slot-pill");
            pill.setAttribute("role", "link");
            pill.tabIndex = 0;
            pill.setAttribute("aria-label", (W.ControllerType[slot.type] || "") + " #1");
            var power = h("span", "slot-power");
            power.title = slot.tip;
            var flame = Icons.flame(16, lit ? "lit" : cooling ? "cooling" : "cold", 1.1);
            if (slot.making) flame.classList.add("flash");
            power.appendChild(flame);
            pill.appendChild(power);
            pill.appendChild(h("span", "slot-num", "1"));
            var chip = h("button", "type-chip");
            chip.type = "button";
            chip.title = W.ControllerType[slot.type] || "";
            chip.setAttribute("aria-label", chip.title);
            chip.appendChild(Icons.type(slot.type, 13));
            chip.addEventListener("click", function (e) {
                e.stopPropagation();
                openAddController(chip);
            });
            pill.appendChild(chip);
            pill.appendChild(h("span", "slot-inst", "#1"));
            pill.appendChild(h("span", "slot-name", slot.name));
            pill.addEventListener("click", function () { go("#/pad/1"); });
            pill.addEventListener("keydown", function (e) {
                if (e.target === pill && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go("#/pad/1"); }
            });
            entry.appendChild(pill);
            list.appendChild(entry);
        }
        pill.classList.toggle("lit", lit);
        pill.classList.toggle("cooling", cooling);
        pill.classList.toggle("cold", !lit && !cooling);
        markNav();
    }

    function renderEngine(slot) {
        var e = engineOf(slot, Shell.status, Shell.link);
        var card = $("engine");
        card.classList.toggle("running", e.key === "Running");
        card.classList.toggle("idle", e.key === "Idle");
        $("shell").classList.toggle("running", e.key === "Running");
        var ring = card.querySelector(".engine-ring");
        var heat = e.key === "Running" ? "lit" : e.key === "Idle" ? "cooling" : "cold";
        if (ring.getAttribute("data-heat") !== heat) {
            ring.setAttribute("data-heat", heat);
            ring.textContent = "";
            ring.appendChild(Icons.flame(15, heat, 1.2));
        }
        card.querySelector(".engine-state").textContent = e.word;
        card.querySelector(".engine-live").textContent = e.live;
        var rate = card.querySelector(".engine-rate");
        rate.textContent = "";
        if (e.rate > 0) {
            var parts = W.Dashboard_PollingHz_Format.split("{0}");
            rate.appendChild(document.createTextNode(parts[0]));
            rate.appendChild(h("b", null, String(Math.round(e.rate))));
            rate.appendChild(document.createTextNode(parts[1]));
        } else {
            rate.appendChild(h("b", null, W.Dashboard_PollingDash));
        }
        // The box's link to the host, which PadForge has no place for, with
        // the reports the host took from the box in the last second.
        var host = Shell.status && Shell.status.host;
        card.title = host ? [W.Host[host.state] || host.state,
            host.speed ? host.speed + " speed" : "", "for " + ago(host.since || 0),
            host.rate > 0 ? host.rate + " reports a second to the host" : "",
            host.event ? "last event: " + host.event : ""].filter(Boolean).join(", ") : "";
    }

    function ago(seconds) {
        if (seconds < 60) return seconds + " s";
        var m = Math.floor(seconds / 60);
        if (m < 60) return m + " min";
        return Math.floor(m / 60) + " h " + (m % 60) + " min";
    }
    Shell.ago = ago;

    // Pages and routes

    var pages = {};
    var current = null;
    var DEFAULT = "#/pad/1";

    Shell.page = function (name, page) { pages[name] = page; };

    function go(hash) {
        if (location.hash === hash) route();
        else location.hash = hash;
    }
    Shell.go = go;

    function parse(hash) {
        var m = /^#\/([a-z]+)(?:\/(\d+))?$/.exec(hash || "");
        if (!m || !pages[m[1]]) return null;
        if (m[1] === "pad" ? m[2] !== "1" : m[2] != null) return null;
        return { name: m[1], slot: m[2] ? +m[2] : 0 };
    }

    function route() {
        var r = parse(location.hash);
        if (!r) {
            history.replaceState(null, "", location.pathname + location.search + DEFAULT);
            r = parse(DEFAULT);
        }
        closeDialog(false);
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
            $("pages").appendChild(page.root);
            if (page.build) page.build(page.root);
            UI.upgrade(page.root);
        }
        page.root.hidden = false;
        current = r.name;
        if (page.show) page.show(page.root, r);
        markNav();
    }

    // The entry of the page that shows is chosen, unless a dialog stands
    // over the page area (MainWindow.xaml.cs 6196, 6236).
    function markNav() {
        var sel = dialog ? null : current;
        var items = document.querySelectorAll("#pane .nav-item");
        for (var i = 0; i < items.length; i++) {
            var on = items[i].getAttribute("data-page") === sel;
            items[i].classList.toggle("active", on);
            if (on) items[i].setAttribute("aria-current", "page");
            else items[i].removeAttribute("aria-current");
        }
        var pill = document.querySelector("#slot-list .slot-pill");
        if (pill) pill.classList.toggle("picked", sel === "pad");
    }

    // Dialogs over the page area (ControllerIcons.xaml 1426-1467): the
    // ground and the frame. Escape, the ground, or a press on the pane or
    // the title bar closes one (MainWindow.xaml.cs 6146-6157).

    var dialog = null;

    function openDialog(kind, label, opener) {
        closeDialog(false);
        var ground = h("div", "shell-dialog");
        var frame = h("div", "shell-dialog-frame");
        frame.setAttribute("role", "dialog");
        frame.setAttribute("aria-modal", "true");
        frame.setAttribute("aria-label", label);
        ground.appendChild(frame);
        ground.addEventListener("mousedown", function (e) { if (e.target === ground) closeDialog(true); });
        $("content").appendChild(ground);
        dialog = { kind: kind, ground: ground, frame: frame, opener: opener || document.activeElement };
        $("pages").setAttribute("inert", "");
        markNav();
        return dialog;
    }

    function closeDialog(returnFocus) {
        if (!dialog) return;
        var d = dialog;
        dialog = null;
        d.ground.remove();
        $("pages").removeAttribute("inert");
        markNav();
        if (returnFocus && d.opener && d.opener.focus) d.opener.focus();
    }
    Shell.closeDialog = closeDialog;

    document.addEventListener("keydown", function (e) {
        if (e.key === "Escape" && dialog && !e.defaultPrevented) {
            e.preventDefault();
            closeDialog(true);
        } else if ((e.key === "k" || e.key === "K") && e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey) {
            e.preventDefault();
            openSearch();
        }
    });

    document.addEventListener("mousedown", function (e) {
        if (!dialog || $("content").contains(e.target)) return;
        if (dialog.kind === "search" && $("tb-search").contains(e.target)) return;
        closeDialog(false);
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

    // Search (Views/SearchPanel.xaml 84-195, Search/SearchService.cs
    // 565-684): the query, the results under their group labels, and a foot
    // of key hints. The box's search reaches its pages, its controller, Add
    // Controller, the controller plugged into it, and the identities it
    // offers, under Presets, where a pick switches the box to that identity.

    var GROUPS = ["pages", "controllers", "devices", "presets", "actions"];

    function searchEntries() {
        var out = [];
        [["home", W.Home_Title], ["devices", W.Devices_Title], ["profiles", W.Profiles_Title],
            ["extras", W.Extras_Title], ["settings", W.Settings_Title], ["about", W.About_Title]].forEach(function (p) {
            out.push({ group: "pages", title: p[1], where: "", open: function () { go("#/" + p[0]); } });
        });
        var slot = slotOf(Shell.status, Shell.link);
        var slotName = (W.ControllerType[slot.type] || "") + " #1";
        if (slot.type) out.push({ group: "controllers", title: slotName, where: slot.name, open: function () { go("#/pad/1"); } });
        var pad = Shell.status && Shell.status.pad;
        if (pad) out.push({ group: "devices", title: pad.name, where: slotName, open: function () { go("#/pad/1"); } });
        var cur = Shell.status && Shell.status.identity;
        Shell.profiles.forEach(function (p) {
            out.push({
                group: "presets", title: p.name, preset: true,
                where: [p.vendor, p.vidpid].filter(Boolean).join(W.Search_WhereSeparator),
                value: p.id === (cur && cur.id) ? W.Main_Active : (W.ControllerType[p.slotType] || ""),
                hay: [p.id, p.kind].join(" "),
                open: function () { go("#/pad/1"); Shell.choose(p.id); }
            });
        });
        out.push({ group: "actions", title: W.Main_AddController, where: "", open: function () { openAddController($("tb-search")); } });
        return out;
    }

    var GROUP_LABEL = {
        pages: W.Search_Group_Pages, controllers: W.Home_Controllers, devices: W.Devices_Title,
        presets: W.Search_Group_Presets, actions: W.Search_Group_Actions
    };

    function openSearch() {
        if (dialog && dialog.kind === "search") {
            dialog.input.focus();
            dialog.input.select();
            return;
        }
        var d = openDialog("search", W.Search_Title, $("tb-search"));
        var frame = d.frame;
        var query = h("div", "search-query");
        query.appendChild(Icons.line("search", 18, 1.8));
        var input = h("input");
        input.type = "text";
        input.placeholder = W.Search_Placeholder;
        input.setAttribute("aria-label", W.Search_Placeholder);
        input.autocomplete = "off";
        input.spellcheck = false;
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
        frame.appendChild(results);
        var foot = h("div", "search-foot");
        foot.appendChild(hint(W.Search_Hint_Move_Format, [W.Search_Key_Up, W.Search_Key_Down]));
        foot.appendChild(hint(W.Search_Hint_Open_Format, [W.Key_Enter]));
        foot.appendChild(hint(W.Search_Hint_Anywhere_Format, [W.Key_Control + " K"]));
        frame.appendChild(foot);

        var shown = [], picked = -1;

        function pick(i) {
            if (!shown.length) return;
            i = Math.max(0, Math.min(shown.length - 1, i));
            if (shown[picked]) {
                shown[picked].row.classList.remove("selected");
                shown[picked].row.setAttribute("aria-selected", "false");
            }
            picked = i;
            var row = shown[picked].row;
            row.classList.add("selected");
            row.setAttribute("aria-selected", "true");
            var top = row.offsetTop, bottom = top + row.offsetHeight;
            if (top < results.scrollTop) results.scrollTop = top - 4;
            else if (bottom > results.scrollTop + results.clientHeight) results.scrollTop = bottom - results.clientHeight + 4;
        }

        function open(i) {
            var r = shown[i];
            if (!r) return;
            closeDialog(false);
            r.entry.open();
        }

        function run() {
            var q = input.value.trim().toLowerCase();
            var words = q.split(/\s+/).filter(Boolean);
            var hits = searchEntries().filter(function (e) {
                // With no query, every result but the identities.
                if (!words.length) return !e.preset;
                var hay = (e.title + " " + e.where + " " + (e.hay || "")).toLowerCase();
                for (var i = 0; i < words.length; i++) if (hay.indexOf(words[i]) < 0) return false;
                return true;
            });
            results.textContent = "";
            shown = [];
            picked = -1;
            GROUPS.forEach(function (g) {
                var inGroup = hits.filter(function (e) { return e.group === g; });
                if (!inGroup.length) return;
                // A word the title starts with puts the result first.
                if (words.length) inGroup.sort(function (a, b) {
                    return (b.title.toLowerCase().indexOf(q) === 0) - (a.title.toLowerCase().indexOf(q) === 0);
                });
                results.appendChild(h("div", "search-group", GROUP_LABEL[g]));
                inGroup.slice(0, 60).forEach(function (e) {
                    var row = h("div", "search-row");
                    row.setAttribute("role", "option");
                    row.setAttribute("aria-selected", "false");
                    var text = h("div", "sr-text");
                    text.appendChild(h("div", "sr-title", e.title));
                    if (e.where) text.appendChild(h("div", "sr-where", e.where));
                    row.appendChild(text);
                    if (e.value) row.appendChild(h("div", "sr-value", e.value));
                    var index = shown.length;
                    row.addEventListener("mousemove", function () { if (picked !== index) pick(index); });
                    row.addEventListener("click", function () { open(index); });
                    results.appendChild(row);
                    shown.push({ entry: e, row: row });
                });
            });
            none.hidden = shown.length > 0;
            none.textContent = shown.length ? "" : format(W.Search_NoResults_Format, input.value.trim());
            results.hidden = !shown.length;
            foot.classList.toggle("bare", !shown.length);
            if (shown.length) pick(0);
        }

        input.addEventListener("input", run);
        input.addEventListener("keydown", function (e) {
            if (e.key === "ArrowDown") { e.preventDefault(); pick(picked + 1); }
            else if (e.key === "ArrowUp") { e.preventDefault(); pick(picked - 1); }
            else if (e.key === "Enter") { e.preventDefault(); open(picked); }
        });
        d.input = input;
        run();
        input.focus();
    }
    Shell.openSearch = openSearch;

    // Add a Controller (Views/AddControllerView.xaml 93-182,
    // AddControllerViewModel.cs 277-282): the three common types and the
    // four others. The box runs one controller, so a type tile switches it
    // to that type's preset: PadForge's default for Xbox, PlayStation and
    // Nintendo (InputManager.Step5.VirtualDevices.cs 2963-2992), and for
    // the others, whose default the box does not offer, the first identity
    // of that type in the box's order. A type with no identity on the box
    // dims, and its line says so.
    var DEFAULT_PRESET = { xbox: "xbox-series-xs-bt", playstation: "dualsense-composite", nintendo: "switch-pro" };

    function presetFor(type) {
        var want = DEFAULT_PRESET[type];
        if (want && Shell.profiles.some(function (p) { return p.id === want; })) return want;
        var first = Shell.profiles.filter(function (p) { return p.slotType === type; })[0];
        return first ? first.id : null;
    }

    function tile(type, big) {
        var id = presetFor(type);
        var b = h("button", "type-tile " + (id ? "available" : "unavailable"));
        b.type = "button";
        b.title = W.ControllerType[type];
        var icon = h("div", "tile-icon");
        icon.appendChild(Icons.type(type, big ? 28 : 22));
        b.appendChild(icon);
        b.appendChild(h("div", "tile-name", W.ControllerType[type]));
        b.appendChild(h("div", "tile-line", id ? W.AddController_Line[type] : format(W.AddController_NoIdentity, W.ControllerType[type])));
        if (!id) b.setAttribute("aria-disabled", "true");
        b.addEventListener("click", function () {
            if (!id) return;
            closeDialog(false);
            go("#/pad/1");
            Shell.choose(id);
        });
        return b;
    }

    function openAddController(opener) {
        var d = openDialog("add", W.AddController_Title, opener);
        var frame = d.frame;
        var head = h("div", "addc-head");
        var titles = h("div", "addc-titles");
        titles.appendChild(h("h1", "addc-title", W.AddController_Title));
        titles.appendChild(h("div", "addc-sub", W.AddController_Subtitle));
        head.appendChild(titles);
        var close = h("button", "ui-button quiet quiet-close");
        close.type = "button";
        close.title = W.Common_Close;
        close.setAttribute("aria-label", W.Common_Close);
        close.appendChild(Icons.line("close", 16, 1.8));
        close.addEventListener("click", function () { closeDialog(true); });
        head.appendChild(close);
        frame.appendChild(head);
        [["common", W.AddController_Common, ["xbox", "playstation", "nintendo"]],
            ["more", W.AddController_MoreOutputs, ["keyboardmouse", "extended", "midi", "vr"]]].forEach(function (s) {
            var section = h("div", "addc-section");
            section.appendChild(h("div", "section-title", s[1]));
            var tiles = h("div", "addc-tiles " + s[0]);
            s[2].forEach(function (t) { tiles.appendChild(tile(t, s[0] === "common")); });
            section.appendChild(tiles);
            frame.appendChild(section);
        });
        frame.appendChild(h("div", "addc-foot", W.AddController_Foot));
        var first = frame.querySelector(".type-tile.available");
        if (first) first.focus();
    }
    Shell.openAddController = openAddController;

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
        // Add Controller's plus: PlusLineGeometry at 12 with a 1.6 stroke
        // (MainWindow.xaml.cs 4759-4772).
        $("add-controller").querySelector(".add-plus").appendChild(Icons.shape(Icons.LINES.plus, 12, { stroke: 1.6, cls: "line-shape" }));
        UI.upgrade(document.body);
        search.addEventListener("click", openSearch);
        $("add-controller").addEventListener("click", function (e) {
            e.preventDefault();
            openAddController($("add-controller"));
        });
        window.addEventListener("hashchange", route);
        render();
        route();
        loadProfiles();
        connect();
    }

    global.BoxShell = Shell;
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
    else setTimeout(start, 0);
})(window);
