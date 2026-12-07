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
    // key). Where a word names the app, PadForge stands in for PadForge.
    var W = Shell.words = {
        Common_Enabled: "Enabled",                     // 75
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
        AddController_Subtitle: "Pick what games should see. The controller is added as soon as you click.", // 144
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
        Search_NoResults_Format: "Nothing in PadForge matches “{0}”.", // 177
        Main_VirtualController_Format: "Virtual Controller {0}", // 185
        Main_EngineStopped: "Engine stopped",          // 186
        Main_AwaitingDevices: "Awaiting devices",      // 187
        Main_VcFailed: "Virtual controller failed",    // 188
        Main_Active: "Forging",                        // 189
        Main_Initializing: "Initializing",             // 190
        Status_Error_Format: "Error: {0}",             // 300
        Status_SlotCreateFailed_Format: "{0} could not be created.", // 301
        Home_Title: "Home",                            // 332
        Home_Controllers: "Controllers",               // SearchService.cs 568
        Home_Device_Sending: "Sending input now",      // 350
        Dashboard_Slot: "Slot",                        // 386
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
        Key_Control: "Ctrl"                            // MainWindow.xaml.cs 6132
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
    // (MainWindow.xaml.cs 4237-4288). Until the host configures the
    // identity, the controller awaits devices, as a slot whose virtual
    // controller is not there does (DashboardViewModel.cs 2240,
    // MainWindow.xaml.cs 4276). While the page has no link, the word is
    // Offline, PadForge's word for a device that is away
    // (DeviceRowViewModel.cs 270), where PadForge says the engine stopped,
    // since the page cannot tell a stopped box from a lost link. With one
    // controller, the engine is idle exactly when that controller is not
    // forging, so the pill's Idle branch (4278-4284) never shows.
    function slotOf(s, link) {
        var id = s && s.identity;
        var host = (s && s.host) || {};
        var on = !!id && id.state !== "stopped";
        var making = on && (id.state === "switching" || id.state === "starting");
        var failed = on && id.state === "failed";
        var devices = s && s.pad ? 1 : 0;
        var up = on && id.state === "running" && host.state === "configured";
        return {
            type: id ? (id.slotType || id.category || "") : "",
            name: id ? id.name : "",
            on: on,
            making: making,
            heat: !on ? "Cold" : making ? "Forging" : devices === 0 ? "Cold" : !link || !up ? "Waiting" : "Forging",
            word: !on ? W.Common_Disabled : making ? W.Main_Initializing : failed ? W.Main_VcFailed
                : devices === 0 ? W.Dashboard_StatusCold : !link ? W.Common_Offline : !up ? W.Main_AwaitingDevices : W.Main_Active,
            tip: !on ? W.Common_Disabled : making ? W.Main_Initializing : devices === 0 ? W.Dashboard_NoDevice
                : !link ? W.Common_Offline : failed ? W.Main_VcFailed : !up ? W.Main_AwaitingDevices : W.Main_Active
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

    // A refused request (Box.cs 388-397 and 458-470). While 20 or more
    // requests were refused in the last minute, the box answers every
    // request with 429, the right code or not, so a page whose cookie went
    // stale must stop asking. On 401 the page loads again. Its address has
    // no ?code= by then (32), so the box answers with its own page that asks
    // for the code, and that page asks nothing more. On 429 the page waits
    // the box's minute. Returns true when the box refused.
    function refused(r, again) {
        if (r.status === 401) { location.reload(); return true; }
        if (r.status === 429) { setTimeout(again, 60000); return true; }
        return false;
    }

    // A socket the box refuses closes with no reason the page can read, so
    // the page asks for the box's status before it opens one again. A box
    // that does not answer is asked again in 2 s.
    function reconnect() {
        fetch("/api/status", { credentials: "same-origin", cache: "no-store" }).then(function (r) {
            if (!refused(r, reconnect)) connect();
        }, function () { setTimeout(reconnect, 2000); });
    }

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
        // When a connection's graph fails, the box closes it with 1011,
        // and the page then waits 30 s before it
        // asks again. After any other close it waits 2 s.
        ws.onclose = function (ev) {
            if (toModel) Model.connect(null);
            setLink(false);
            setTimeout(reconnect, ev && ev.code === 1011 ? 30000 : 2000);
        };
        ws.onerror = function () { try { ws.close(); } catch (e) { } };
    }

    // A controller that could not be made puts PadForge's error on the
    // message line, where it stays until the next message: "Error: Virtual
    // Controller 1 could not be created." (InputManager.Step5.VirtualDevices.cs
    // 3221 and 3231-3232, InputService.cs 12026-12032). The box runs one
    // controller, so its number is 1.
    function createFailed() {
        return format(W.Status_Error_Format,
            format(W.Status_SlotCreateFailed_Format, format(W.Main_VirtualController_Format, 1)));
    }

    var wasFailed = false;

    function onStatus(s) {
        Shell.status = s;
        var id = s.identity;
        if (Shell.pending && id && id.id === Shell.pending && id.state === "running") {
            Shell.pending = null;
            emit("pending", null);
        }
        // An identity that fails to start is a controller that could not be
        // made. The box's own sentence for it (s.host.event) stays off the
        // line, as PadForge keeps a failure's mechanism out of its message
        // line and in its log (InputManager.cs 4883-4888).
        var failed = !!id && id.state === "failed";
        if (failed && !wasFailed) Shell.message(createFailed(), true);
        wasFailed = failed;
        render();
        emit("status", s);
    }

    // The identities

    // A refused request goes by refused(), and any other failure is tried
    // again in 3 s.
    function loadProfiles() {
        fetch("/api/profiles", { credentials: "same-origin" }).then(function (r) {
            if (refused(r, loadProfiles)) return null;
            if (!r.ok) throw new Error("status " + r.status);
            return r.json();
        }).then(function (list) {
            if (!list) return;
            Shell.profiles = list;
            emit("profiles", list);
        }).catch(function () { setTimeout(loadProfiles, 3000); });
    }

    // Asks the box to present the identity id. The pick stays pending until
    // the status says it runs. device is the InstanceGuid of the device the
    // controller takes, which goes with the switch as CreateController
    // hands it to AssignDeviceToSlot (MainWindow.xaml.cs 6264-6274), or
    // nothing. The identity that runs is not asked for again, device or
    // not, since the box starts an identity over on every switch (Box.cs
    // 534-553, Supervisor.SwitchAsync).
    Shell.choose = function (id, device) {
        var cur = Shell.status && Shell.status.identity;
        if (!id || (cur && cur.id === id && cur.state === "running")) return;
        Shell.pending = id;
        emit("pending", id);
        fetch("/api/identity", {
            method: "POST",
            credentials: "same-origin",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(device ? { id: id, device: device } : { id: id })
        }).then(function (r) {
            if (!r.ok) throw new Error("status " + r.status);
        }).catch(function () {
            // The box did not take the switch, so the controller asked for
            // was not made.
            Shell.pending = null;
            emit("pending", null);
            Shell.message(createFailed(), true);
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
    // controller off. PadForge's type chip opens its type bar, a row of the
    // types at the pill's right where a click changes the type
    // (MainWindow.xaml.cs 4426-4431, ShowTypeBar 5609-5712,
    // AddRetypeButtons 5719). The page has no type bar yet, so its chip
    // opens Add a Controller, whose tiles change the type. The entry stays
    // and only the card inside it is drawn again on a change (4595), so the
    // focus on the entry stays there, and a dialog the entry opened gives
    // the focus back to it (ShellDialog.cs 103-104). The focus on the old
    // card's chip goes to the new card's chip (4184-4190, 4596-4604). A
    // dialog the old chip opened gives the focus back to nothing, since
    // that chip no longer shows.
    var shownPill = "";

    function renderSlot(slot) {
        var list = $("slot-list");
        var lit = slot.heat === "Forging", cooling = slot.heat === "Waiting";
        var key = [slot.type, slot.name, slot.on, slot.heat, slot.making, slot.tip].join("|");
        var pill = list.querySelector(".slot-pill");
        if (!pill) {
            list.textContent = "";
            var entry = h("div", "slot-entry");
            pill = h("div", "slot-pill");
            pill.setAttribute("role", "link");
            pill.tabIndex = 0;
            pill.addEventListener("click", function () { go("#/pad/1"); });
            pill.addEventListener("keydown", function (e) {
                if (e.target === pill && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); go("#/pad/1"); }
            });
            entry.appendChild(pill);
            list.appendChild(entry);
            shownPill = "";
        }
        if (key !== shownPill) {
            shownPill = key;
            var oldChip = pill.querySelector(".type-chip");
            var chipHadFocus = !!oldChip && document.activeElement === oldChip;
            pill.textContent = "";
            // The entry is named by its slot, "Slot 1", and its preset is
            // read after the name (MainWindow.xaml.cs 4181-4183,
            // AccessibleNames.cs 116-117).
            pill.setAttribute("aria-label", W.Dashboard_Slot + " 1");
            if (slot.name) pill.setAttribute("aria-description", slot.name);
            else pill.removeAttribute("aria-description");
            // The power toggle reads as a toggle named Enabled, on while the
            // controller is, and its tooltip is read after its state
            // (MainWindow.xaml.cs 4308-4330, StateToggleButton.cs 47-72).
            // The box cannot turn its controller off, so it takes no click.
            var power = h("span", "slot-power");
            power.setAttribute("role", "button");
            power.setAttribute("aria-label", W.Common_Enabled);
            power.setAttribute("aria-pressed", slot.on ? "true" : "false");
            power.setAttribute("aria-disabled", "true");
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
            if (chipHadFocus) chip.focus();
        }
        pill.classList.toggle("lit", lit);
        pill.classList.toggle("cooling", cooling);
        pill.classList.toggle("cold", !lit && !cooling);
        markNav();
    }

    // The engine's block has no tooltip (MainWindow.xaml 286-403). The
    // rate's words are PollingFrequencyText's, the number in
    // Dashboard_PollingHz_Format or the dash (DashboardViewModel.cs 234-235),
    // which is the name PadForge gives the rate (MainWindow.xaml 398-400).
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
    }

    // Pages and routes

    var pages = {};
    var current = null;
    var DEFAULT = "#/pad/1";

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

    // With focus true, the page takes the focus once it shows (takeFocus).
    var focusNext = false;

    function go(hash, focus) {
        focusNext = !!focus;
        if (location.hash === hash) route();
        else location.hash = hash;
    }
    Shell.go = go;

    // Puts the focus on the page's first control once the page shows,
    // unless it is in the page already, by the page's own focusFirst
    // (PadPage.xaml.cs 2578-2590). PadForge asks it for a controller opened
    // from the keyboard: a tile of Add a Controller and Search's controller
    // result (MainWindow.xaml.cs 6264-6280, SearchNavigator.cs 65-67 and
    // 162-167). One opened by the pointer leaves the focus where it is.
    function takeFocus(page) {
        if (!page.focusFirst || page.root.hidden || page.root.contains(document.activeElement)) return;
        page.focusFirst(page.root);
    }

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
            // Each page scrolls in a plain ScrollViewer, which takes WPF-UI's
            // bar (ScrollViewer.xaml 47-64 and 72).
            page.root.setAttribute("data-ui", "ScrollViewer");
            $("pages").appendChild(page.root);
            if (page.build) page.build(page.root);
            UI.upgrade(page.root);
        }
        page.root.hidden = false;
        current = r.name;
        if (page.show) page.show(page.root, r);
        markNav();
        if (focusNext) {
            focusNext = false;
            takeFocus(page);
        }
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

    // Dialogs over the page area (Controls/ShellDialog.cs,
    // ControllerIcons.xaml 1426-1467): the ground and the frame, kind
    // "search" or "add". Escape closes either and gives the focus back to
    // what opened it (ShellDialog.cs 93-112, MainWindow.xaml.cs 2413, 6107).
    // Search also closes on a press on its ground (MainWindow.xaml 470,
    // ShellDialog.cs 57-65 and 114-124), or outside it on the pane or the
    // title bar, its box there excepted (MainWindow.xaml.cs 6146-6157). Add
    // a Controller closes when a sidebar entry opens a page, the page that
    // shows included (ActivateNavItem, 4607-4619), and stays open on any
    // other press.

    var dialog = null;

    function openDialog(kind, label, opener) {
        closeDialog(false);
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
        dialog = { kind: kind, ground: ground, frame: frame, opener: opener || document.activeElement };
        $("pages").setAttribute("inert", "");
        markNav();
        return dialog;
    }

    function closeDialog(returnFocus) {
        if (!dialog) return;
        var d = dialog;
        dialog = null;
        if (d.closed) d.closed();
        if (d.ground.boxBar) d.ground.boxBar.stop();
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
        if (!dialog || dialog.kind !== "search" || $("content").contains(e.target)) return;
        if ($("tb-search").contains(e.target)) return;
        closeDialog(false);
    }, true);

    // The pill's type chip opens Add a Controller, so a click on it leaves
    // one that is open as it is.
    document.addEventListener("click", function (e) {
        if (!dialog || dialog.kind !== "add" || !(e.target instanceof Element)) return;
        if (e.target.closest("#pane .nav-item, #slot-list .slot-pill") && !e.target.closest(".type-chip")) closeDialog(false);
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
    // of key hints. The box's search reaches the results PadForge's search
    // adds in code (AddDynamic, 622-684) that the box has: its pages, its
    // controller, Add Controller and the controller plugged into it, each
    // with no second line. A device opens Devices (SearchNavigator.cs
    // 72-75). PadForge adds no preset among them.

    var GROUPS = ["pages", "controllers", "devices", "actions"];

    function searchEntries() {
        var out = [];
        [["home", W.Home_Title], ["devices", W.Devices_Title], ["profiles", W.Profiles_Title],
            ["extras", W.Extras_Title], ["settings", W.Settings_Title], ["about", W.About_Title]].forEach(function (p) {
            out.push({ group: "pages", title: p[1], where: "", open: function () { go("#/" + p[0]); } });
        });
        var slot = slotOf(Shell.status, Shell.link);
        if (slot.type) out.push({ group: "controllers", title: (W.ControllerType[slot.type] || "") + " #1", where: "", open: function () { go("#/pad/1", keyLast); } });
        var pad = Shell.status && Shell.status.pad;
        if (pad) out.push({ group: "devices", title: pad.name, where: "", open: function () { go("#/devices"); } });
        out.push({ group: "actions", title: W.Main_AddController, where: "", open: function () { openAddController($("tb-search")); } });
        return out;
    }

    var GROUP_LABEL = {
        pages: W.Search_Group_Pages, controllers: W.Home_Controllers, devices: W.Devices_Title,
        actions: W.Search_Group_Actions
    };

    // The words Search had when it last closed, and where its list was
    // scrolled. PadForge keeps one Search for the window's life and shows
    // and hides it (ShellDialog.cs 84-105), so it opens again on its words
    // (SearchViewModel.cs 92-99, MainWindow.xaml.cs 6159-6202) with its list
    // where it was.
    var searchWords = "", searchScroll = 0;

    // What a screen reader hears for a result: its title, its place and its
    // value (SearchResult.cs 46-57).
    function spoken(e) {
        var name = e.title;
        if (e.where) name += ", " + e.where;
        if (e.value) name += ", " + e.value;
        return name;
    }

    function openSearch() {
        if (dialog && dialog.kind === "search") {
            dialog.input.focus();
            dialog.input.select();
            return;
        }
        // What had the focus takes it back (MainWindow.xaml.cs 6192,
        // 6211-6213).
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
        d.closed = function () {
            sizes.disconnect();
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
            said.textContent = r ? spoken(r.entry) : "";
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
            closeDialog(false);
            r.entry.open();
        }

        function run() {
            var q = input.value.trim().toLowerCase();
            var words = q.split(/\s+/).filter(Boolean);
            var hits = searchEntries().filter(function (e) {
                // No query, no result (SearchService.cs 456-459).
                if (!words.length) return false;
                var hay = (e.title + " " + e.where).toLowerCase();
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
                    row.setAttribute("aria-label", spoken(e));
                    var text = h("div", "sr-text");
                    text.appendChild(h("div", "sr-title", e.title));
                    if (e.where) text.appendChild(h("div", "sr-where", e.where));
                    row.appendChild(text);
                    if (e.value) row.appendChild(h("div", "sr-value", e.value));
                    var index = shown.length;
                    // A row opens on the left button's release over it, and
                    // the pointer picks nothing (SearchPanel.xaml 18,
                    // SearchPanel.xaml.cs 55-58).
                    row.addEventListener("mouseup", function (ev) {
                        if (ev.button === 0 && !held) open(index);
                    });
                    results.appendChild(row);
                    shown.push({ entry: e, row: row });
                });
            });
            // The line that says nothing matches, while words typed find
            // nothing (SearchViewModel.cs 105-108).
            var nothing = !shown.length && words.length > 0;
            none.hidden = !nothing;
            none.textContent = nothing ? format(W.Search_NoResults_Format, input.value.trim()) : "";
            results.hidden = !shown.length;
            foot.classList.toggle("bare", !shown.length);
            // The first result is picked after each query, and the list
            // keeps its scroll (SearchViewModel.cs 109).
            select(shown.length ? 0 : -1);
        }

        input.addEventListener("input", function () {
            searchWords = input.value;
            run();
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
                open(picked);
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
        run();
        fit();
        results.scrollTop = searchScroll;
        input.focus();
        input.select();
    }
    Shell.openSearch = openSearch;

    // Add a Controller (Views/AddControllerView.xaml 93-182,
    // AddControllerViewModel.cs 277-282): the three common types and the
    // four others. The box runs one controller, so a type tile switches it
    // to that type's preset: PadForge's default for Xbox, PlayStation and
    // Nintendo (InputManager.Step5.VirtualDevices.cs 2963-2992), and for
    // the others, whose default the box does not offer, the first identity
    // of that type in the box's order. A type with no identity on the box
    // cannot be picked. Its icon and name dim and its cursor is No
    // (AddControllerView.xaml 52-55, ControllerIcons.xaml 1516-1518). It
    // keeps its line and has its name as tooltip, as a tile below its own
    // cap does in PadForge once all 16 slots are taken
    // (AddControllerViewModel.cs 81-111). There the dialog's notice says why
    // (AddController_Full_Format, Strings.resx 161), and the page has no
    // notice. PadForge's words for its other reasons, MIDI not running, VR
    // without SteamVR and a type at its cap (103-110), are not the box's
    // reasons, so they do not show.
    var DEFAULT_PRESET = { xbox: "xbox-series-xs-bt", playstation: "dualsense-composite", nintendo: "switch-pro" };

    function presetFor(type) {
        var want = DEFAULT_PRESET[type];
        if (want && Shell.profiles.some(function (p) { return p.id === want; })) return want;
        var first = Shell.profiles.filter(function (p) { return p.slotType === type; })[0];
        return first ? first.id : null;
    }

    function tile(type, big, device) {
        var id = presetFor(type);
        var b = h("button", "type-tile " + (id ? "available" : "unavailable"));
        b.type = "button";
        b.title = W.ControllerType[type];
        var icon = h("div", "tile-icon");
        icon.appendChild(Icons.type(type, big ? 28 : 22));
        b.appendChild(icon);
        b.appendChild(h("div", "tile-name", W.ControllerType[type]));
        b.appendChild(h("div", "tile-line", W.AddController_Line[type]));
        // Named by its type, with its line read after the name
        // (AddControllerView.xaml 32-33 and 65-66).
        b.setAttribute("aria-label", W.ControllerType[type]);
        b.setAttribute("aria-description", W.AddController_Line[type]);
        if (!id) b.setAttribute("aria-disabled", "true");
        b.addEventListener("click", function () {
            if (!id) return;
            var fromKeyboard = keyLast;
            closeDialog(false);
            go("#/pad/1", fromKeyboard);
            Shell.choose(id, device);
        });
        return b;
    }

    // Opens Add a Controller (MainWindow.OpenAddController, MainWindow.xaml.cs
    // 6224-6241). device is the InstanceGuid of the device the new
    // controller takes, absent or the empty Guid for none, and a tile press
    // sends it with the switch (2410-2411, 6264-6274). An Add a Controller
    // already open stays as it is (6232). The focus goes to the first tile
    // that can be picked, else to the X (AddControllerView.FocusFirstChoice).
    function openAddController(opener, device) {
        if (dialog && dialog.kind === "add") return;
        var d = openDialog("add", W.AddController_Title, opener);
        // A Guid as .NET writes one, and not the empty Guid, all zeros.
        var guid = String(device || "");
        d.device = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(guid) && /[1-9a-f]/i.test(guid) ? guid : "";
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
            s[2].forEach(function (t) { tiles.appendChild(tile(t, s[0] === "common", d.device)); });
            section.appendChild(tiles);
            frame.appendChild(section);
        });
        frame.appendChild(h("div", "addc-foot", W.AddController_Foot));
        (frame.querySelector(".type-tile.available") || close).focus();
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
        // The pane's list scrolls in a DynamicScrollViewer (Shell.xaml 185).
        document.querySelector("#pane .pane-list").setAttribute("data-ui", "DynamicScrollViewer");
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
