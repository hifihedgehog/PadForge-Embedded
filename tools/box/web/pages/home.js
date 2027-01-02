// Home, from PadForge's Views/HomePage.xaml with HomePage.xaml.cs,
// HomePage.Cards.cs and ViewModels/DashboardViewModel.Home.cs, .Cards.cs,
// .FirstRun.cs and DashboardViewModel.cs (bb59658c8). Line numbers are
// HomePage.xaml's unless a file is named.
//
// Where the state comes from: the page reads PadForge's own members from the
// box's graph (padforge.model), as PadForge's Home binds
// DashboardViewModel. Root.Live.Engine is the DashboardViewModel
// (EngineStateKey, EngineStatus, PollingFrequency, OnlineDevices,
// ShowAddController, HomeCards, the offer's and the first page's members),
// Root.Live.Slots holds one SlotSummary per controller in the cards' order,
// Root.Live.Devices one DeviceRowViewModel per device, and Root.Pads the
// PadViewModel of each card's slot, whose preset and type its picture is
// drawn from. HomePage's events run MainWindow's handlers for them
// (MainWindow.xaml.cs 2414-2524): a handler that runs a service's lines is
// a call on the root, the offer's Not Now is the Dashboard's own command,
// and a handler that opens a page or a dialog opens the shell's.
// The page keeps only the view's own state: whether detailed cards would run
// past the window (HomePage.Cards.cs) and a drag in progress.
(function () {
    "use strict";

    var S = window.BoxShell;
    var UI = window.BoxUI;
    var Icons = window.BoxIcons;

    // PadForge's words (Resources/Strings/Strings.resx, bb59658c8, line by
    // key).
    var W = BoxWords({
        Common_Start: "Start",                                          // 106
        Common_Stopping: "Stopping\u2026",                                   // 87
        Common_Offline: "Offline",                                      // 101
        Main_DeleteVC: "Delete virtual controller",                     // 179
        Main_AddController: "Add Controller",                           // 142
        Main_EngineStopped: "Engine stopped",                           // 186
        Common_Enabled: "Enabled",                                      // 75
        Dashboard_InputEngine: "Input Engine",                          // 353
        Home_Title: "Home",                                             // 332
        Home_Hero_Forging: "Games see every controller that is live.",  // 333
        Home_Hero_Idle: "The engine is on and no controller is live.",  // 334
        Home_Hero_Stopped: "Start the engine to bring your controllers back.", // 335
        Home_Stat_PollingRate: "Polling rate",                          // 336
        Home_Stat_ControllersLive: "Controllers live",                  // 337
        Home_Stat_DevicesConnected: "Devices connected",                // 338
        Home_Card_Power: "Turn this controller on or off",              // 339
        Home_Device_NotConnected: "Not connected",                      // 343
        Home_Cards: "Cards",                                            // 344
        Home_Cards_Detailed: "Detailed",                                // 345
        Home_Cards_Compact: "Compact",                                  // 346
        Home_Cards_Auto: "Auto",                                        // 347
        Home_Cards_Auto_Tooltip: "Detailed while the cards fit the window, compact once they would run past it", // 348
        Home_Device_Sending: "Sending input now",                       // 350
        Home_Controllers: "Controllers",                                // 354
        Home_OpenExtras: "Open Extras",                                 // 363
        Home_ExtrasInUse: "Extras in Use",                              // 355
        Home_ExtraOn_Format: "On. {0}",                                 // 356
        Home_MoreExtras: "{0} more in [Extras]. An extra is off until you turn it on.", // 362
        Home_Offer_Use: "Use It",                                       // 366
        Home_RecordingWaiting_Review: "Review",                         // 1420
        Review_Delete: "Delete",                                        // 1403
        Home_FirstRun_Title: "What should games see?",                  // 367
        Home_FirstRun_Body: "PadForge turns this controller into the one your games expect. Pick one to begin. " +
            "You can change it later with one click.",              // 368
        Home_FirstRun_BodyNoDevice: "PadForge turns your controller into the one your games expect. Pick one to " +
            "begin. You can change it later with one click.",       // 369
        Home_FirstRun_Kbm_Line: "Play keyboard and mouse games with a pad.", // 370
        Home_FirstRun_MoreTypes_Format: "More types: [{0}, {1}, {2} and {3}]", // 371
        Home_FirstRun_Mapped: "Buttons, sticks and triggers are mapped 1:1 as the controller is made.", // 372
        Home_FirstRun_Pair: "Pair a Bluetooth controller",              // 373
        Home_FirstRun_Profile: "Start from a ready-made profile",       // 374
        Home_FirstRun_Connected: "Connected",                           // 375
        Home_FirstRun_DeviceLine_Format: "Bluetooth, battery {0}",      // 376
        Home_FirstRun_Battery_Format: "Battery {0}",                    // 377
        Home_FirstRun_NoDevice: "No controller connected",              // 378
        Home_FirstRun_NoDeviceLine: "Connect one with a cable or over Bluetooth.", // 379
        Dashboard_Mapped: " mapped, ",                                  // 380
        Dashboard_Connected: " connected",                              // 381
        Dashboard_EngineFlame_Running: "Engine running. Click to stop.", // 382
        Dashboard_EngineFlame_Idle: "Engine idle. Click to stop.",      // 383
        Dashboard_EngineFlame_Stopped: "Engine stopped. Click to start.", // 384
        Dashboard_SlotCard_Configure: "Configure this controller",      // 385
        Pad_DrivenBy: "Driven by",                                      // 388
        Pad_AddDevice: "Add Device",                                    // 389
        Pad_Transport_Bluetooth: "Bluetooth",                           // 390
        Pad_AssignOffer_Dismiss: "Not Now",                             // 5546
        Mapping_NoDeviceMapped: "No device mapped",                     // 2828
        Extras_Title: "Extras",                                         // 438
        Extras_Subtitle: "Optional features. Each one stays out of the way until you turn it on.", // 439
        AddController_Xbox_Line: "The layout most PC games expect.",    // 150
        AddController_PlayStation_Line: "For games with PlayStation prompts, touchpad and lightbar.", // 151
        ControllerType_Xbox: "Xbox",                                    // 130-136
        ControllerType_PlayStation: "PlayStation",
        ControllerType_Nintendo: "Nintendo",
        ControllerType_Extended: "Extended",
        ControllerType_KeyboardMouse: "Keyboard + Mouse",
        ControllerType_MIDI: "MIDI",
        ControllerType_VR: "VR"
    });

    // A VirtualControllerType's name in the interface's language
    // (PadViewModel.cs 684-690).
    var TYPE_NAMES = { Xbox: W.ControllerType_Xbox, PlayStation: W.ControllerType_PlayStation,
        Nintendo: W.ControllerType_Nintendo, Extended: W.ControllerType_Extended,
        KeyboardMouse: W.ControllerType_KeyboardMouse, Midi: W.ControllerType_MIDI, Vr: W.ControllerType_VR };

    // VirtualControllerType by name, and the shell's names for the icons.
    var TYPE_KEYS = { Xbox: "xbox", PlayStation: "playstation", Nintendo: "nintendo", Extended: "extended",
        KeyboardMouse: "keyboardmouse", Midi: "midi", Vr: "vr" };
    // SlotControllerTypes holds the enum's number.
    var TYPE_BY_NUMBER = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];

    function typeName(t) {
        if (typeof t === "number") t = TYPE_BY_NUMBER[t] || "Xbox";
        return t || "";
    }

    // HomePage.Cards.cs: the sizes of the cards and Auto's rule.
    var DETAILED_MIN = 470, COMPACT_MIN = 300, CARD_GAP = 16;
    // HomeCardSize (DashboardViewModel.Cards.cs 6-11). The box sends an enum by
    // its name and takes a set of one by its name.
    var HOME_CARDS = { Auto: "Auto", Detailed: "Detailed", Compact: "Compact" };

    // ZackslyTriggerOuterBodyGeometry (Resources/ControllerIcons.xaml 47),
    // the trigger of Sticks & Triggers, after Zacksly's "Xbox Series Button
    // Icons and Controls" (CC BY 3.0), as the stick in shell/icons.js.
    var TRIGGER = "M404.07,376.92a30.76,30.76,0,0,1-1.95-2.73c-60.72-96.54-25.86-219-17.11-245.72.92-2.79,15.68-30.76-13.66-35.17-2.54-.38-5-1.09-7.57-1.09H139.45a26.66,26.66,0,0,0-25,17.14c-17.16,45.89-14.79,123-14.45,131.94,0,.58.06,1.15.11,1.72C112.4,382.06,233.75,414.53,254.94,419.15a26.82,26.82,0,0,0,5.79.64H385.27a26.56,26.56,0,0,0,10.48-2.11C424.22,405.38,408.31,382.29,404.07,376.92Z";

    // KindIcon (Controls/KindIcon.cs) on a card. PadForge draws a kind's
    // glyph from Segoe MDL2 Assets (Common/DeviceTypeGlyph.cs 24-51), which
    // cannot ship: the Fluent icons symbols.js holds stand in for the
    // controller, the keyboard and the mouse, and a kind with no stand-in
    // shows no icon. A wheel, a joystick and a flight stick draw
    // DeviceTypeGlyph's own lines (ShapeFor, 59-74) as KindIcon does: a
    // square of 17/18 of the size, lines 1.5 in 17, the drawing's bounds
    // filling the square less one line.
    var KIND_SYMBOL = { "\uE7FC": "Games24", "\uE765": "Keyboard24", "\uE962": "CursorClick24" };
    var KIND_SHAPE = {
        Wheel: { d: "M5,12 A7,7 0 1 1 19,12 A7,7 0 1 1 5,12 Z M10.1,12 A1.9,1.9 0 1 1 13.9,12 A1.9,1.9 0 1 1 10.1,12 Z M10.1,12 L5,12 M13.9,12 L19,12 M12,13.9 L12,19",
            box: [5, 5, 14, 14] },
        Joystick: { d: "M9,7 A3,3 0 1 1 15,7 A3,3 0 1 1 9,7 Z M12,10 L12,15.5 M7,15.5 L17,15.5 A2,2 0 0 1 19,17.5 A2,2 0 0 1 17,19.5 L7,19.5 A2,2 0 0 1 5,17.5 A2,2 0 0 1 7,15.5 Z",
            box: [5, 4, 14, 15.5] }
    };
    KIND_SHAPE.FlightStick = KIND_SHAPE.Joystick;

    function kindIcon(glyph, key, size) {
        var shape = !glyph && KIND_SHAPE[key];
        if (shape) {
            var side = size * 17 / 18, width = side * 1.5 / 17;
            var scale = (side - width) / Math.max(shape.box[2], shape.box[3]);
            var view = side / scale;
            var cx = shape.box[0] + shape.box[2] / 2, cy = shape.box[1] + shape.box[3] / 2;
            var svg = UI.strokeIcon(shape.d, side, width / scale);
            svg.setAttribute("viewBox", (cx - view / 2) + " " + (cy - view / 2) + " " + view + " " + view);
            return svg;
        }
        var name = KIND_SYMBOL[glyph];
        return name ? UI.symbol(name, size) : null;
    }

    function h(tag, cls, text) { return S.h(tag, cls, text); }
    function fmt(f) { return S.format.apply(null, arguments); }
    function line(name, size, width) { return Icons.line(name, size, width); }

    function button(cls, text) {
        var b = h("button", "ui-button " + cls, text);
        b.type = "button";
        return b;
    }

    // BracketPart (DashboardViewModel.Home.cs): the text before the first
    // [ ] pair, inside it, and after it.
    function bracketPart(text, part) {
        var a = text.indexOf("["), b = a < 0 ? -1 : text.indexOf("]", a);
        if (a < 0 || b < 0) return part === 0 ? text : "";
        return part === 0 ? text.slice(0, a) : part === 1 ? text.slice(a + 1, b) : text.slice(b + 1);
    }

    // FormatRuns.SplitValue over Dashboard_PollingHz_Format "{0:F0} Hz"
    // (DashboardViewModel.Home.cs): the words before the number, the number,
    // and the words after it. The dash stands in while there is no rate.
    function pollingRuns(rate) {
        var f = S.words.Dashboard_PollingHz_Format.replace("{0:F0}", "{0}"), at = f.indexOf("{0}");
        var number = rate > 0 ? String(Math.round(rate)) : S.words.Dashboard_PollingDash;
        return { lead: f.slice(0, at), number: number, tail: rate > 0 ? f.slice(at + 3) : "" };
    }

    // Extras in Use (HomePage.xaml 1430-1575, DashboardViewModel.Home.cs
    // 240-300): the extras of the box's Extras page that are on, in its
    // catalog's order (extras.js EXTRAS), each with its live status, and
    // how many are off. The page counts the extras its own Extras page
    // offers, since the box leaves some of PadForge's fifteen out. One with
    // nothing to turn on (x.of, extras.js) shows while it can be used, and is
    // never among those that are off.
    //
    // The tile of Game Mods (1498-1503), which the box's Extras page leaves
    // out, is left out here too, for the reason extras.js gives at EXTRAS.
    function extrasOf(engine) {
        var catalog = S.extrasOffered ? S.extrasOffered() : [];
        function boundTo(x) { return x.of ? x.of() : engine; }
        var on = catalog.filter(function (x) { return boundTo(x)[x.on] === true; });
        return {
            live: engine.IsEngineOn === true,
            rest: catalog.filter(function (x) { return !x.of && on.indexOf(x) < 0; }).length,
            on: on.map(function (x) {
                var status = S.extraStatus(x, engine);
                return {
                    key: x.key, symbol: x.symbol, title: x.title, line: x.line, action: x.action || "",
                    status: status == null ? "" : String(status)
                };
            })
        };
    }

    // The state, read from the graph. Once the page has been without its link
    // for a while (S.offline), what the graph says of the engine and the
    // controllers is old and a press would reach nothing. Home then says
    // Offline, shows nothing as running and leaves out what a press asks
    // the box for (can).

    function fromModel(root) {
        var live = root && root.Live;
        var engine = live && live.Engine;
        if (!engine) return null;
        var can = !S.offline;
        var slots = (live.Slots || []).filter(Boolean).map(function (s) {
            return slotView(s, can, artOf(s, S.padOf(s.PadIndex | 0)));
        });
        var key = can && engine.EngineStateKey || "Stopped";
        var extras = extrasOf(engine);
        if (!can) extras.live = false;
        var firstRow = null;
        (live.Devices || []).forEach(function (d) {
            if (d && engine.FirstRunDeviceGuid && d.InstanceGuid === engine.FirstRunDeviceGuid) firstRow = d;
        });
        return {
            can: can,
            engineObj: engine,
            extras: extras,
            engine: {
                key: key,
                status: can ? engine.EngineStatus || "" : W.Common_Offline,
                hero: can ? heroLine(key) : "",
                rate: can ? +engine.PollingFrequency || 0 : 0,
                liveCount: slots.filter(function (s) { return s.heat === "Forging"; }).length,
                count: slots.length,
                online: can ? engine.OnlineDevices | 0 : 0
            },
            slots: slots,
            showAdd: !!engine.ShowAddController,
            homeCards: engine.HomeCards == null ? HOME_CARDS.Auto : engine.HomeCards,
            offer: can && engine.HasHomeOffer ? { guid: engine.HomeOfferGuid, lead: engine.HomeOfferLead || "",
                name: engine.HomeOfferName || "", tail: engine.HomeOfferTail || "" } : null,
            // The waiting recording (RecordingWaitingCard.xaml 17-43), shown
            // while HasWaitingRecording.
            waiting: can && engine.HasWaitingRecording ? { text: engine.WaitingRecordingText || "" } : null,
            first: firstRunView(key, can, engine.FirstRunDeviceGuid, engine.FirstRunDeviceName, firstRow)
        };
    }

    // HeroLine (DashboardViewModel.Home.cs 54-61).
    function heroLine(key) {
        return key === "Running" ? W.Home_Hero_Forging : key === "Idle" ? W.Home_Hero_Idle
            : key === "Stopping" ? W.Common_Stopping : W.Home_Hero_Stopped;
    }

    // A SlotSummary's members the cards show (DashboardViewModel.cs
    // 2085-2607), copied out so the page never holds the graph's objects,
    // and the art its picture is drawn from (artOf). Without the box (can)
    // the card is cold and says Offline.
    function slotView(s, can, art) {
        function device(d) {
            var v = deviceView(d);
            if (!can) v.sending = false;
            return v;
        }
        var devices = (s.MappedDevices || []).filter(Boolean).map(device);
        return {
            pad: s.PadIndex | 0,
            number: s.SlotNumber || (s.PadIndex | 0) + 1,
            type: typeName(s.OutputType),
            inst: s.TypeInstanceLabel || "1",
            preset: s.PresetName || "",
            enabled: s.IsEnabled !== false,
            initializing: can && !!s.IsInitializing,
            heat: can && s.Heat || "Cold",
            word: can ? s.StateWord || "" : W.Common_Offline,
            hint: can ? s.WaitHint || "" : "",
            devices: devices,
            mapped: s.MappedDeviceCount != null ? s.MappedDeviceCount | 0 : devices.length,
            connected: s.ConnectedDeviceCount != null ? s.ConnectedDeviceCount | 0
                : devices.filter(function (d) { return d.online; }).length,
            first: s.FirstDevice ? device(s.FirstDevice) : null,
            firstNote: s.FirstDeviceNote || "",
            stages: (s.StageLedger || []).filter(Boolean).map(function (st) {
                return { kind: st.Kind, hot: can && !!st.IsHot, summary: st.Summary || "" };
            }),
            art: art || null,
            can: can
        };
    }

    // The 2D/3D choice of the pad page, one for every picture: PadForge's
    // one Use2DControllerView (PicturesAreStills, InputService.cs
    // 4346-4350), Main.Settings in the box's graph (pages/pad-mappings.js,
    // mode). PadForge starts in 3D (SettingsViewModel.cs 2373).
    function pictureMode() {
        var root = window.padforge && padforge.model && padforge.model.root ? padforge.model.root() : null;
        var s = root && root.Main && root.Main.Settings;
        return s && typeof s === "object" && s.Use2DControllerView === true ? "2d" : "3d";
    }

    // The art a card's picture is drawn from, by the slot's pad as
    // SetSlotPicture asks PictureOf (InputService.cs 4361-4386): its preset
    // (ProfileId) and its type (OutputType), by the rule of
    // StagePictures.HasBody (Common/StagePictures.cs 15-29 and 128-135). An
    // Xbox and a PlayStation controller always have a body, their family's
    // oldest where the preset has no art of its own. A Nintendo and an
    // Extended controller have one only with art of their own
    // (HasDedicatedArt), and the other types none, so the card shows the
    // type's symbol. The 2D art is the box's own, made by PadForge's lines in
    // the finish the pad's store names (PathFor, 34-48, LiveArt.From), and
    // comes as the summary's LiveArt. The box draws no model, so it makes the
    // art in either view, and the card has it where the browser draws no
    // model. The model is the family StillFor draws (141-146), by
    // ResolveAssetFolders (HMaestroProfileCatalog.cs 900-983, ported as
    // BoxModel3D.assetFolders), in the finish the pad's store names for it
    // (GetModelAppearance, 4386), whose bundle viewer3d.js names
    // (colorwayKey). While the slot's pad has not come, the picture waits.
    function artOf(s, pad) {
        var type = typeName(pad ? pad.OutputType : s.OutputType);
        if (type !== "Xbox" && type !== "PlayStation" && type !== "Nintendo" && type !== "Extended") return null;
        if (!pad) return { pending: true };
        var folders = BoxModel3D.assetFolders(pad.ProfileId, type);
        if ((type === "Nintendo" || type === "Extended") && !folders.dedicated) return null;
        return { flat: s.LiveArt && Array.isArray(s.LiveArt.Layers) ? s.LiveArt.$id : null, model: folders.name3D,
            appearances: pad.Model3DAppearances, mode: pictureMode() };
    }

    // PadViewModel.MappedDeviceInfo (PadViewModel.cs 1225-1402).
    function deviceView(d) {
        return {
            name: d.Name || "",
            online: d.IsOnline !== false,
            sending: !!d.IsSending,
            bluetooth: !!d.IsBluetooth,
            battery: d.HasBattery ? d.BatteryText || "" : "",
            low: !!d.BatteryLow,
            // TypeGlyph starts as the controller's glyph (PadViewModel.cs 1327).
            glyph: d.TypeGlyph == null ? "\uE7FC" : d.TypeGlyph,
            kind: d.TypeKey || ""
        };
    }

    // The first page's card (DashboardViewModel.FirstRun.cs 47-126).
    function firstRunView(key, can, guid, name, row) {
        var stopped = key === "Stopped";
        var has = !!guid && guid !== "00000000-0000-0000-0000-000000000000";
        var showsDevice = !stopped && has;
        var lineText = "";
        if (showsDevice && row) {
            // DeviceLine.Parts: Bluetooth with the battery, the battery, or
            // Bluetooth alone (FirstRun.cs 115-121).
            var bt = !!row.IsBluetoothLink, battery = row.HasBattery ? row.BatteryText || "" : "";
            lineText = bt && battery ? fmt(W.Home_FirstRun_DeviceLine_Format, battery)
                : battery ? fmt(W.Home_FirstRun_Battery_Format, battery)
                : bt ? W.Pad_Transport_Bluetooth : "";
        }
        return {
            stopped: stopped,
            showsDevice: showsDevice,
            showsNoDevice: !stopped && !has,
            title: !can ? W.Common_Offline : stopped ? W.Main_EngineStopped : has ? name || "" : W.Home_FirstRun_NoDevice,
            line: lineText,
            body: showsDevice ? W.Home_FirstRun_Body : W.Home_FirstRun_BodyNoDevice
        };
    }

    // HomePage's events (HomePage.xaml.cs 65-117) run MainWindow's handlers
    // for them (MainWindow.xaml.cs 2414-2524). send runs a command of the
    // DashboardViewModel, or a name the box takes for it. call runs one of
    // the box's calls on the root (model/PageRoot.cs, PageRoot.Shell.cs and
    // PageRoot.Home.cs), each the handler's own lines.
    function send(view, command, arg) {
        if (view && view.can && view.engineObj && window.padforge && padforge.model) padforge.model.invoke(view.engineObj, command, arg);
    }

    function call(name, arg) {
        S.invoke(S.root(), name, arg);
    }

    // The first page's device as the Dashboard holds it when a handler
    // reads it (FirstRunDeviceGuid, MainWindow.xaml.cs 2416-2417).
    function firstDevice(view) {
        return (view && view.engineObj && view.engineObj.FirstRunDeviceGuid) || null;
    }

    // SlotCardClicked (MainWindow.xaml.cs 2520-2524): NavigateToSlot opens
    // the page of the slot's tag, Pad and the slot index plus one (6034-6037),
    // and the page takes the focus when a key was the last input
    // (PadPage.KeyboardWasLast). The stage opens it from a key and the card
    // from the pointer.
    function openSlot(slot, fromKey) {
        S.go("#/pad/" + (slot.pad + 1), fromKey);
    }

    // A line PadForge speaks as its text changes (Common/LiveText.cs).
    function polite(line) {
        line.setAttribute("aria-live", "polite");
        return line;
    }

    // The page.

    var page = { root: null, view: null, shown: "", runPast: false, drag: null, hover: null };

    function current() {
        var root = window.padforge && padforge.model && padforge.model.root && padforge.model.root();
        return root ? fromModel(root) : null;
    }

    // The page draws again when anything it shows changes, except the
    // polling rate, which changes every second and is set in place. The
    // parts whose own words and state did not change keep their nodes
    // (draw).
    function refresh() {
        if (!page.root) return;
        var view = current();
        page.view = view;
        var key = JSON.stringify(view, function (k, v) { return k === "engineObj" || k === "rate" ? undefined : v; });
        if (key === page.shown && !page.dirty && !page.whole) {
            if (view && page.rateEl) setRate(page.rateEl, view.engine.rate);
            return;
        }
        if (page.drag) { page.pending = true; return; }
        page.shown = key;
        var whole = page.whole;
        page.dirty = false;
        page.whole = false;
        draw(view, whole);
    }

    function setRate(el, rate) {
        var runs = pollingRuns(rate);
        el.textContent = "";
        el.appendChild(document.createTextNode(runs.lead));
        el.appendChild(h("b", null, runs.number));
        el.appendChild(document.createTextNode(runs.tail));
    }

    // Home's parts: the engine card, the offer, the waiting recording, the
    // heading with the Cards choice, each controller's card (fillCards) and
    // the extras. A part that did not change keeps its nodes. A part whose
    // words or state changed is drawn again, and its nodes take the new
    // words and state in place (morph), so a press, the pointer's hover and
    // the focus on one of its controls go on through a change of that part
    // as of any other. PadForge's Home binds each control, so a change sets
    // the bound value and leaves the control (HomePage.xaml).
    // Everything is drawn anew when the page shows again, since its
    // pictures go while it is hidden, when the graph is a new one, whose
    // objects the handlers act on, and when the page turns from the first
    // page to the cards or back.
    function draw(view, whole) {
        var root = page.root, parts = page.parts;
        drawGen++;
        var shape = !view ? "none" : view.slots.length ? "home" : "first";
        var engineObj = view ? view.engineObj : null;
        if (whole || !parts || parts.shape !== shape || parts.engineObj !== engineObj) {
            root.textContent = "";
            parts = page.parts = { shape: shape, engineObj: engineObj, regions: {}, cards: { d: {}, c: {} }, column: null, add: null };
            page.rateEl = null;
            page.grid = null;
        }
        var made = [];
        if (!view) {
            // No state yet: the page's frame and title (575-581).
            if (!parts.column) {
                parts.column = h("div", "page-column wide");
                parts.column.appendChild(h("h1", "page-title home-title", W.Home_Title));
            }
            place(root, [parts.column]);
        } else if (shape === "first") {
            place(root, part(parts, made, "first", JSON.stringify([view.first, view.can]), function () { return [drawFirstRun(view)]; }));
        } else {
            // HomeContent (575 on).
            if (!parts.column) {
                parts.column = h("div", "page-column wide home-content");
                parts.title = h("h1", "page-title home-title", W.Home_Title);
                parts.grid = h("div", "home-cards");
                parts.grid.setAttribute("role", "list");
                parts.grid.setAttribute("aria-label", W.Home_Controllers);   // 881
            }
            page.grid = parts.grid;
            var nodes = [parts.title];
            var engineKey = JSON.stringify([view.engine, view.can], function (k, v) { return k === "rate" ? undefined : v; });
            var engineCard = part(parts, made, "engine", engineKey, function () { return [drawEngine(view)]; });
            page.rateEl = engineCard[0].querySelector(".home-stat-value.rate");
            setRate(page.rateEl, view.engine.rate);
            nodes = nodes.concat(engineCard);
            // A band that comes while Home shows is spoken as it comes, since
            // a line put on the page with its words in it is not (S.say).
            if (view.offer && !parts.regions.offer && parts.drawn) S.say(view.offer.lead + view.offer.name + view.offer.tail);
            if (view.waiting && !parts.regions.waiting && parts.drawn) S.say(view.waiting.text);
            if (view.offer) nodes = nodes.concat(part(parts, made, "offer", JSON.stringify(view.offer), function () { return [drawOffer(view)]; }));
            else delete parts.regions.offer;
            if (view.waiting) nodes = nodes.concat(part(parts, made, "waiting", JSON.stringify(view.waiting), function () { return [drawWaiting(view)]; }));
            else delete parts.regions.waiting;
            parts.drawn = true;
            nodes = nodes.concat(part(parts, made, "head", JSON.stringify([view.engine.count, view.homeCards, view.can]), function () { return [drawHead(view)]; }));
            nodes.push(parts.grid);
            nodes = nodes.concat(part(parts, made, "extras", JSON.stringify(view.extras), function () { return drawExtras(view); }));
            place(parts.column, nodes);
            place(root, [parts.column]);
        }
        made.forEach(function (n) { UI.upgrade(n); });
        if (view && view.slots.length) fitCards(view);
        sweepPictures(false);
        // A model made while its card was being built had no room to
        // measure. Its card stands on the page now. A picture whose room
        // keeps its size through a redraw tells its observer nothing.
        Object.keys(pictures).forEach(function (pad) {
            if (pictures[pad].model) placeLive(pictures[pad]);
        });
    }

    // One of Home's parts: its nodes as they were drawn while key, what it
    // shows, stays the same. Else build draws it anew, and the nodes on the
    // page take what the new ones show where each is the same element
    // (morph), or else the new ones take their place. Either way they go in
    // made, the nodes to upgrade.
    function part(parts, made, name, key, build) {
        var p = parts.regions[name];
        if (p && p.key === key) return p.nodes;
        var drawn = build();
        if (p && p.nodes.length === drawn.length && p.nodes.every(function (n, i) { return sameElement(n, drawn[i]); })) {
            p.nodes.forEach(function (n, i) { morph(n, drawn[i]); });
            p.key = key;
        } else {
            p = parts.regions[name] = { key: key, nodes: drawn };
        }
        made.push.apply(made, p.nodes);
        return p.nodes;
    }

    // Puts nodes in parent in that order. What is no longer there goes
    // first, so a node that stays is never taken out and put back, which
    // would drop a press, the hover and the focus on it.
    function place(parent, nodes) {
        Array.prototype.slice.call(parent.childNodes).forEach(function (n) {
            if (nodes.indexOf(n) < 0) parent.removeChild(n);
        });
        nodes.forEach(function (n, i) {
            if (parent.childNodes[i] !== n) parent.insertBefore(n, parent.childNodes[i] || null);
        });
    }

    // What tells two of Home's elements apart past their tag: a card's
    // controller and a tile's extra, which their handlers act on, and the
    // element's part, its first class past the shared looks of the shell's
    // controls. Two elements that agree on these are one element drawn
    // again.
    var IDENTITY = ["data-pad", "data-key"];
    var SHARED_LOOKS = { "ui-button": true, "state-pill": true, "card-border": true };
    // The classes the page sets on a drawn element, which a new drawing
    // does not carry: the preset's slide (slide).
    var OWN_CLASSES = ["sliding", "slide-ltr", "slide-rtl"];

    function partOf(el) {
        var list = el.classList;
        for (var i = 0; list && i < list.length; i++) if (!SHARED_LOOKS[list[i]]) return list[i];
        return "";
    }

    function sameElement(a, b) {
        if (a.nodeType !== b.nodeType) return false;
        if (a.nodeType !== 1) return true;
        if (a.namespaceURI !== b.namespaceURI || a.tagName !== b.tagName) return false;
        for (var i = 0; i < IDENTITY.length; i++) if (a.getAttribute(IDENTITY[i]) !== b.getAttribute(IDENTITY[i])) return false;
        return partOf(a) === partOf(b);
    }

    // Makes old, on the page, show what neu, the same element drawn anew,
    // shows: old's attributes and text become neu's, each child of neu that
    // is the same element as one of old's, in order, sets that one in
    // place, and the others take the places of old's. PadForge's bindings
    // set a changed value on the control that shows it and leave the
    // control where it is (HomePage.xaml). A picture's box takes neu's
    // children as they are, since a picture is one element that goes to
    // its card's box when the card is drawn (stage) and draws itself.
    function morph(old, neu) {
        if (old.nodeType !== 1) {
            if (old.nodeValue !== neu.nodeValue) old.nodeValue = neu.nodeValue;
            return;
        }
        var own = OWN_CLASSES.filter(function (c) { return old.classList.contains(c); });
        copyAttributes(old, neu);
        own.forEach(function (c) { old.classList.add(c); });
        ["boxDevice", "boxStage"].forEach(function (k) {
            if (k in neu) old[k] = neu[k];
            else delete old[k];
        });
        var kids = Array.prototype.slice.call(neu.childNodes);
        if (old.classList.contains("home-picture")) {
            place(old, kids);
            return;
        }
        var olds = Array.prototype.slice.call(old.childNodes), at = 0, keep = [];
        kids.forEach(function (k) {
            for (var j = at; j < olds.length; j++) {
                if (sameElement(olds[j], k)) {
                    morph(olds[j], k);
                    keep.push(olds[j]);
                    at = j + 1;
                    return;
                }
            }
            keep.push(k);
        });
        place(old, keep);
    }

    // A control's upgrade marks it done (data-ui-done, controls.js), which
    // a new drawing does not carry, so that mark stays.
    function copyAttributes(old, neu) {
        var i, a;
        for (i = old.attributes.length - 1; i >= 0; i--) {
            a = old.attributes[i];
            if (a.name === "data-ui-done") continue;
            if (!neu.hasAttributeNS(a.namespaceURI, a.localName)) old.removeAttributeNS(a.namespaceURI, a.localName);
        }
        for (i = 0; i < neu.attributes.length; i++) {
            a = neu.attributes[i];
            if (old.getAttributeNS(a.namespaceURI, a.localName) !== a.value) old.setAttributeNS(a.namespaceURI, a.name, a.value);
        }
    }

    // FirstRunPanel (475-573). The handlers read the page's view when they
    // run, since a part outlives the view it was drawn from.
    function drawFirstRun(view) {
        var f = view.first;
        var panel = h("div", "home-first");
        var card = h("div", "card-border home-first-card" + (f.showsDevice ? " device" : ""));
        var tile = h("div", "home-first-tile");
        tile.appendChild(line("devices", 24, 1.6));
        card.appendChild(tile);
        var text = h("div", "home-first-text");
        polite(text.appendChild(h("div", "home-first-title", f.title)));   // 505
        if (f.showsDevice && f.line) text.appendChild(h("div", "home-first-line", f.line));
        if (f.showsNoDevice) text.appendChild(h("div", "home-first-none", W.Home_FirstRun_NoDeviceLine));
        card.appendChild(text);
        if (f.showsDevice) card.appendChild(h("div", "home-first-connected", W.Home_FirstRun_Connected));
        if (f.stopped && view.can) {
            // Start only ever starts (HomePage.xaml.cs 134-138).
            var start = button("quiet home-first-start", W.Common_Start);
            start.title = W.Dashboard_EngineFlame_Stopped;
            start.addEventListener("click", function () { if (page.view && page.view.first.stopped) send(page.view, "EngineToggleRequested", null); });
            card.appendChild(start);
        }
        panel.appendChild(card);
        panel.appendChild(h("h1", "home-first-heading", W.Home_FirstRun_Title));
        panel.appendChild(h("div", "home-first-body", f.body));

        // ControllerTypeChoice.FirstRunSet: Xbox, PlayStation and
        // Keyboard + Mouse.
        var types = h("div", "home-first-types");
        [["Xbox", W.AddController_Xbox_Line], ["PlayStation", W.AddController_PlayStation_Line], ["KeyboardMouse", W.Home_FirstRun_Kbm_Line]].forEach(function (t) {
            var b = h("button", "type-tile " + (view.can ? "available" : "unavailable"));
            b.type = "button";
            if (!view.can) b.setAttribute("aria-disabled", "true");
            var icon = h("div", "tile-icon");
            icon.appendChild(Icons.type(TYPE_KEYS[t[0]], 30));
            b.appendChild(icon);
            b.appendChild(h("div", "tile-name", TYPE_NAMES[t[0]]));
            b.appendChild(h("div", "tile-line", t[1]));
            b.setAttribute("aria-label", TYPE_NAMES[t[0]]);   // 440-441
            b.setAttribute("aria-description", t[1]);
            // FirstRunTile_Click (HomePage.xaml.cs 119-123) raises
            // FirstRunTypeChosen (MainWindow.xaml.cs 2416): the controller
            // is made with the first page's device, and its page opens.
            b.addEventListener("click", function () {
                if (S.invoke(S.root(), "CreateController", { Type: t[0], Device: firstDevice(page.view) })) S.expectMove(false);
            });
            types.appendChild(b);
        });
        panel.appendChild(types);

        var moreFormat = fmt(W.Home_FirstRun_MoreTypes_Format, TYPE_NAMES.Nintendo, TYPE_NAMES.Extended, TYPE_NAMES.Midi, TYPE_NAMES.Vr);
        var more = h("div", "home-first-more");
        more.appendChild(document.createTextNode(bracketPart(moreFormat, 0)));
        // FirstRunMoreTypesRequested (2417): Add a Controller for the first
        // page's device.
        var link = S.inlineLink("home-link", bracketPart(moreFormat, 1), function () { S.openAddController(link, firstDevice(page.view)); });
        more.appendChild(link);
        more.appendChild(document.createTextNode(bracketPart(moreFormat, 2)));
        panel.appendChild(more);

        // Each line has a class of its own, since a line comes and goes with
        // the device and the others keep their nodes and handlers (partOf).
        var foot = h("div", "home-first-foot");
        if (f.showsDevice) foot.appendChild(h("div", "home-first-mapped", W.Home_FirstRun_Mapped));
        if (view.can) {
            // FirstRunPairRequested (2418): the Devices page.
            var pair = S.inlineLink("home-link", W.Home_FirstRun_Pair, function () { S.go("#/devices"); });
            foot.appendChild(h("div", "home-first-pair")).appendChild(pair);
        }
        // FirstRunProfileRequested (2419): Get Profiles on its starters,
        // which pages/profiles-get.js draws over any page.
        var profile = S.inlineLink("home-link", W.Home_FirstRun_Profile, function () {
            var root = padforge.model.root();
            if (root && root.Main && root.Main.Settings) padforge.model.invoke(root.Main.Settings, "GetProfilesCommand", "Starters");
        });
        foot.appendChild(h("div", "home-first-profile")).appendChild(profile);
        panel.appendChild(foot);
        return panel;
    }

    // The heading and the size of the cards (841-879).
    function drawHead(view) {
        var head = h("div", "home-heading");
        var title = h("div", "home-heading-title");
        title.appendChild(h("h2", "home-section-title", W.Home_Controllers));
        title.appendChild(h("span", "home-heading-count", String(view.engine.count)));
        head.appendChild(title);
        if (view.can) {
            var choice = h("div", "home-cards-choice");
            choice.appendChild(h("span", "home-cards-label", W.Home_Cards));
            var track = h("div", "segment-track");
            track.setAttribute("role", "radiogroup");
            track.setAttribute("aria-label", W.Home_Cards);
            [[HOME_CARDS.Detailed, W.Home_Cards_Detailed], [HOME_CARDS.Compact, W.Home_Cards_Compact], [HOME_CARDS.Auto, W.Home_Cards_Auto]].forEach(function (c) {
                var seg = h("button", "segment", c[1]);
                seg.type = "button";
                seg.setAttribute("role", "radio");
                seg.setAttribute("aria-checked", String(view.homeCards === c[0]));
                if (c[0] === HOME_CARDS.Auto) seg.title = W.Home_Cards_Auto_Tooltip;
                seg.addEventListener("click", function () {
                    var now = page.view;
                    if (now && now.engineObj) padforge.model.set(now.engineObj, "HomeCards", c[0]);
                });
                track.appendChild(seg);
            });
            choice.appendChild(track);
            head.appendChild(choice);
        }
        return head;
    }

    // Extras (1430-1575): the extras in use, each as a tile that opens
    // it, and the line that counts the others, or, with none on, the
    // heading, the intro line and Open Extras (OpenExtras_Click,
    // HomePage.xaml.cs 158).
    function drawExtras(view) {
        var ex = view.extras, inUse = !!(ex && ex.on.length), nodes = [];
        var extras = h("div", "home-extras-head");
        extras.appendChild(h("h2", "home-section-title", inUse ? W.Home_ExtrasInUse : W.Extras_Title));
        nodes.push(extras);
        if (inUse) {
            var tiles = h("div", "home-extra-tiles");
            ex.on.forEach(function (x) { tiles.appendChild(homeTile(x, ex.live)); });
            nodes.push(tiles);
            if (ex.rest > 0) nodes.push(restLine(ex.rest));
        } else {
            nodes.push(h("div", "home-extras-intro", W.Extras_Subtitle));
            var open = button("home-extras-open", W.Home_OpenExtras);
            open.addEventListener("click", function () { S.go("#/extras"); });
            nodes.push(open);
        }
        return nodes;
    }

    // HomeExtraTile (ControllerIcons.xaml 1320-1418): a card whose face
    // opens the extra (ExtraInUse_OpenRequested, HomePage.xaml.cs 152): its
    // glyph on a 40 square, its name, and its live status, or "On." and its
    // line while it reports none, with its action at the end. The card turns
    // steel while the engine is not live (Heat.IsLive).
    function homeTile(x, live) {
        var t = h("div", "card-border home-extra-tile" + (live ? " lit" : ""));
        t.setAttribute("data-key", x.key);
        var face = h("button", "home-extra-open");
        face.type = "button";
        face.setAttribute("aria-label", x.title);
        if (x.status) face.setAttribute("aria-description", x.status);
        var square = h("div", "home-extra-square");
        square.setAttribute("aria-hidden", "true");
        square.appendChild(window.BoxIcons.shape(window.BoxSymbols.regular[x.symbol], 18));
        face.appendChild(square);
        var words = h("div", "home-extra-words");
        words.appendChild(h("div", "home-extra-title", x.title));
        if (x.status) words.appendChild(h("div", "home-extra-status", x.status));
        else words.appendChild(h("div", "home-extra-online", W.Home_ExtraOn_Format.replace("{0}", x.line)));
        face.appendChild(words);
        face.addEventListener("click", function () { openExtra(x.key); });
        t.appendChild(face);
        if (x.action) {
            var act = button("home-extra-action", x.action);
            act.addEventListener("click", function () { openExtra(x.key); });
            t.appendChild(act);
        }
        return t;
    }

    function openExtra(key) {
        S.extrasOpenKey = key;
        S.go("#/extras");
    }

    // The line under the tiles (1557-1564): Home_MoreExtras with the count
    // of extras off, its bracketed word a link that opens Extras
    // (ExtrasRestLead, ExtrasRestLink and ExtrasRestTail).
    function restLine(n) {
        var text = W.Home_MoreExtras.replace("{0}", String(n));
        var a = text.indexOf("["), b = a < 0 ? -1 : text.indexOf("]", a);
        var line = h("div", "home-extras-line");
        if (b < 0) {
            line.textContent = text;
            return line;
        }
        line.appendChild(document.createTextNode(text.slice(0, a)));
        line.appendChild(S.inlineLink("home-extras-link", text.slice(a + 1, b), function () { S.go("#/extras"); }));
        line.appendChild(document.createTextNode(text.slice(b + 1)));
        return line;
    }

    // EngineCard (591-805).
    function drawEngine(view) {
        var e = view.engine;
        var state = e.key === "Running" ? "running" : e.key === "Idle" ? "idle" : e.key === "Stopping" ? "stopping" : "stopped";
        var card = h("div", "home-engine " + state);
        card.appendChild(h("div", "home-engine-wash"));
        var row = h("div", "home-engine-line");

        var flame = h(view.can ? "button" : "div", "home-engine-flame" + (view.can ? " can" : ""));
        if (view.can) {
            flame.type = "button";
            flame.title = e.key === "Running" ? W.Dashboard_EngineFlame_Running : e.key === "Idle" ? W.Dashboard_EngineFlame_Idle
                : e.key === "Stopping" ? W.Common_Stopping : W.Dashboard_EngineFlame_Stopped;
            flame.addEventListener("click", function () { send(page.view, "EngineToggleRequested", null); });
        }
        // EngineFlame (651-656): the button's name, and whether the engine
        // is on, idle and stopping included (IsEngineOn,
        // DashboardViewModel.cs 208-211).
        flame.setAttribute("aria-label", W.Dashboard_InputEngine);
        if (view.can) flame.setAttribute("aria-pressed", String(state !== "stopped"));
        var f = Icons.flame(29, state === "running" ? "lit" : state === "idle" || state === "stopping" ? "cooling" : "cold", 1.6);
        if (state === "stopping") f.classList.add("flash");
        flame.appendChild(f);
        row.appendChild(flame);

        var text = h("div", "home-engine-text");
        polite(text.appendChild(h("div", "home-engine-status", e.status)));   // 749
        if (e.hero) text.appendChild(h("div", "home-engine-hero", e.hero));
        row.appendChild(text);

        var stats = h("div", "home-engine-stats");
        var rate = h("div", "home-stat-value rate");
        setRate(rate, e.rate);
        page.rateEl = rate;
        stats.appendChild(stat(rate, W.Home_Stat_PollingRate));
        var live = h("div", "home-stat-value");
        live.appendChild(h("b", null, String(e.liveCount)));
        live.appendChild(h("span", "of", " / " + e.count));
        stats.appendChild(stat(live, W.Home_Stat_ControllersLive));
        var online = h("div", "home-stat-value");
        online.appendChild(h("b", null, String(e.online)));
        stats.appendChild(stat(online, W.Home_Stat_DevicesConnected));
        row.appendChild(stats);
        card.appendChild(row);
        return card;
    }

    function stat(value, label) {
        var s = h("div", "home-stat");
        s.appendChild(value);
        s.appendChild(h("div", "home-stat-label", label));
        return s;
    }

    // HomeOffer (806-833).
    function drawOffer(view) {
        var o = view.offer;
        var bar = h("div", "home-offer");
        bar.appendChild(line("devices", 20, 1.7));
        var text = polite(h("div", "home-offer-line"));   // 814
        text.appendChild(document.createTextNode(o.lead));
        text.appendChild(h("b", null, o.name));
        text.appendChild(document.createTextNode(o.tail));
        bar.appendChild(text);
        var use = button("ember-primary", W.Home_Offer_Use);
        // HomeOfferUseRequested (HomePage.xaml.cs 145-150, MainWindow.xaml.cs
        // 2415): Add a Controller for the device the offer names while it
        // makes one, with the button taking the focus back.
        use.addEventListener("click", function () {
            var dash = page.view && page.view.engineObj;
            if (dash && dash.HasHomeOffer) S.openAddController(use, dash.HomeOfferGuid);
        });
        bar.appendChild(use);
        var dismiss = button("quiet", W.Pad_AssignOffer_Dismiss);
        dismiss.addEventListener("click", function () { send(page.view, "DismissHomeOfferCommand", null); });
        bar.appendChild(dismiss);
        return bar;
    }

    // The waiting recording (HomePage.xaml 835, RecordingWaitingCard.xaml
    // 17-43): the offer's band with the recorder's dot, the line and Review
    // and Delete. Review opens Read Your Recording and Delete deletes the
    // recording (RecordingWaitingCard.xaml.cs 22-28, MainWindow.ProblemRecording.cs
    // 104-115). The box runs the card's own handlers.
    function drawWaiting(view) {
        var bar = h("div", "home-offer home-waiting");
        var dot = h("span", "home-waiting-dot");
        dot.setAttribute("aria-hidden", "true");
        bar.appendChild(dot);
        var text = h("div", "home-offer-line", view.waiting.text);
        polite(text);
        bar.appendChild(text);
        var buttons = h("div", "home-offer-buttons");
        var review = button("ember-primary", W.Home_RecordingWaiting_Review);
        review.addEventListener("click", function () { send(page.view, "RecordingReview_Click", null); });
        buttons.appendChild(review);
        var del = button("quiet", W.Review_Delete);
        del.addEventListener("click", function () { send(page.view, "RecordingDelete_Click", null); });
        buttons.appendChild(del);
        bar.appendChild(buttons);
        return bar;
    }

    // The cards, detailed or compact (HomePage.Cards.cs): the user's choice,
    // or under Auto detailed while their grid ends inside the window.
    // What makes detailed cards taller or shorter (Cards.cs 112-121): the
    // cards, their devices, a wait hint, the choice and the Add tile.
    function cardsVersion(view) {
        return JSON.stringify([view.slots.map(function (s) { return [s.pad, s.mapped, s.hint]; }), view.homeCards, view.showAdd]);
    }

    // Under Auto the cards are detailed until detailed cards run past the
    // window, then compact while detailed ones would (ReadCardsFit,
    // HomePage.Cards.cs 148-174). Detailed cards are measured where they
    // stand. While the cards are compact, detailed ones are measured off
    // the page (detailedHeight), so the cards on the page stay. Once
    // detailed cards ran past at a size of the page, a place of the grid on
    // it and a version of the cards, they still do until one of them changes,
    // so they are not measured again and a measurement a pixel off cannot
    // switch the cards back and forth (46-51).
    function fitCards(view) {
        var grid = page.grid, root = page.root;
        if (!grid) return;
        var choice = view.homeCards;
        if (choice !== HOME_CARDS.Auto) {
            fillCards(view, choice === HOME_CARDS.Compact);
            return;
        }
        var now = root.offsetWidth + "x" + root.offsetHeight + "|" + Math.round(gridTop()) + "|" + cardsVersion(view);
        if (!page.runPast) {
            fillCards(view, false);
            if (!runsPast(grid.offsetHeight)) return;
            page.ranPastAt = now;
            page.runPast = true;
            fillCards(view, true);
            return;
        }
        fillCards(view, true);
        if (now === page.ranPastAt || runsPast(grid.offsetHeight)) return;
        if (runsPast(detailedHeight(view))) {
            page.ranPastAt = now;
            return;
        }
        page.runPast = false;
        fillCards(view, false);
    }

    // RunPast (HomeCardSizes, DashboardViewModel.Cards.cs 25-26): the
    // grid's top on the page plus a height of the grid, against the height
    // the window shows.
    function runsPast(height) {
        return gridTop() + height > page.root.clientHeight + 0.5;
    }

    function gridTop() {
        var root = page.root;
        return page.grid.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
    }

    // DetailedCardsHeight (191-217): the height the grid has with detailed
    // cards at its width. The cards are made in a grid of that width that
    // shows nothing and takes no room, measured and let go. They take no
    // picture (stage), and the Add Controller tile is measured at its least
    // height (AddTileMinHeight, 35).
    var ADD_TILE_MIN = 132, measuring = false;

    function detailedHeight(view) {
        var grid = page.grid, width = grid.clientWidth;
        var hold = h("div");
        hold.setAttribute("aria-hidden", "true");
        hold.style.cssText = "position: absolute; left: 0; top: 0; height: 0; overflow: hidden; visibility: hidden; pointer-events: none; width: " + width + "px";
        var probe = h("div", "home-cards");
        probe.style.setProperty("--cols", columnsAt(width, false));
        measuring = true;
        try {
            view.slots.forEach(function (slot) { probe.appendChild(detailedCard(slot)); });
        } finally {
            measuring = false;
        }
        if (view.showAdd && view.can) {
            var add = h("div");
            add.style.minHeight = ADD_TILE_MIN + "px";
            probe.appendChild(add);
        }
        hold.appendChild(probe);
        grid.parentNode.appendChild(hold);
        var height = probe.offsetHeight;
        grid.parentNode.removeChild(hold);
        return height;
    }

    // TileGridPanel.Columns (Controls/TileGridPanel.cs 77-86): as many
    // columns as fit at the cards' least width with 16 between.
    function setColumns(grid, compact) {
        grid.style.setProperty("--cols", columnsAt(grid.clientWidth, compact));
    }

    function columnsAt(width, compact) {
        var min = compact ? COMPACT_MIN : DETAILED_MIN;
        return Math.max(1, Math.floor((width + CARD_GAP) / (min + CARD_GAP)));
    }

    // The cards in the grid. A card stays while what it is drawn from
    // stays (cardKey), with its devices' sending lights and its stage
    // chips' heat set in place (keepLive). When that changed it is drawn
    // anew and the card on the page takes the new one's words and state in
    // place (redrawCard). Detailed and compact cards are kept apart, since
    // Auto turns from one to the other.
    function fillCards(view, compact) {
        var grid = page.grid, parts = page.parts, size = compact ? "c" : "d";
        var was = parts.cards[size], now = {}, nodes = [], made = [];
        grid.classList.toggle("compact", compact);
        setColumns(grid, compact);
        view.slots.forEach(function (slot) {
            var key = cardKey(slot), had = was[slot.pad], c;
            if (had && had.key === key) {
                c = had.el;
                keepPicture(c, slot);
                keepLive(c, slot);
            } else {
                var drawn = compact ? compactCard(slot) : detailedCard(slot);
                if (had && sameElement(had.el, drawn)) {
                    c = had.el;
                    redrawCard(c, drawn, slot);
                } else {
                    c = drawn;
                }
                made.push(c);
            }
            now[slot.pad] = { key: key, el: c };
            nodes.push(c);
        });
        parts.cards[size] = now;
        if (view.showAdd && view.can) {
            if (!parts.add) {
                parts.add = addCard(view);
                made.push(parts.add);
            }
            nodes.push(parts.add);
        }
        place(grid, nodes);
        made.forEach(function (n) { UI.upgrade(n); });
    }

    // What a card is drawn from, less its devices' sending and its stage
    // chips' heat, which change while input flows, and the picture it
    // shows (pictureChoice), which also follows what the page has loaded.
    function cardKey(slot) {
        var choice = pictureChoice(slot.art);
        return JSON.stringify(slot, function (k, v) { return k === "sending" || k === "hot" ? undefined : v; })
            + "|" + (choice ? choice.kind + "|" + choice.key + (choice.colorway ? "|" + choice.colorway.Id : "") : "");
    }

    // A kept card claims its picture for this draw, as stage does for a new
    // card, and takes it back when the other size of card held it last.
    function keepPicture(c, slot) {
        var rec = pictureFor(slot), room = c.querySelector(".home-picture");
        if (rec && room && rec.el.parentNode !== room) {
            rec.room = room;
            room.appendChild(rec.el);
        }
    }

    // A card drawn again, with the card on the page taking its words and
    // state (morph). The picture, which the new drawing took (stage), goes
    // back with it, and the picture's box is the kept card's. Each device
    // line keeps its own light. A preset that slides while the pointer is
    // on the card slides again over its new words.
    function redrawCard(c, drawn, slot) {
        var label = c.querySelector(".home-preset"), words = label ? label.textContent : null;
        morph(c, drawn);
        var rec = pictures[slot.pad], room = c.querySelector(".home-picture");
        if (rec && room && rec.el.parentNode === room) rec.room = room;
        Array.prototype.forEach.call(c.querySelectorAll(".home-device"), function (r) { r.boxLight = r.querySelector(".home-light"); });
        label = c.querySelector(".home-preset");
        if (page.hover === c && label && label.textContent !== words) {
            still(c);
            slide(c);
        }
    }

    // The slot a card stands for, as the page's view has it now, since a
    // card outlives the view it was drawn from (redrawCard).
    function slotNow(pad) {
        var slots = page.view ? page.view.slots : [];
        for (var i = 0; i < slots.length; i++) if (slots[i].pad === pad) return slots[i];
        return null;
    }

    // The sending lights and the stage chips' heat on a kept card, as
    // deviceRow and chips draw them.
    function keepLive(c, slot) {
        Array.prototype.forEach.call(c.querySelectorAll(".home-device"), function (r) {
            var d = r.boxDevice === "first" ? slot.first : slot.devices[r.boxDevice];
            if (!d || !r.boxLight) return;
            r.boxLight.classList.toggle("sending", d.sending);
            if (d.sending) r.boxLight.title = W.Home_Device_Sending;
            else r.boxLight.removeAttribute("title");
        });
        Array.prototype.forEach.call(c.querySelectorAll(".home-chip"), function (chip) {
            var st = slot.stages[chip.boxStage];
            if (st) chip.classList.toggle("hot", st.hot);
        });
    }

    function heatClass(slot) {
        return slot.heat === "Forging" ? "forging" : slot.heat === "Waiting" ? "waiting" : "cold";
    }

    function cardShell(slot, compact) {
        var c = h("div", "home-card " + (compact ? "compact " : "detailed ") + heatClass(slot));
        c.setAttribute("role", "listitem");
        c.setAttribute("data-pad", slot.pad);
        c.setAttribute("data-type", slot.type);
        c.addEventListener("pointerdown", function (e) { pressCard(e, c, slotNow(slot.pad) || slot); });
        // The preset slides while the pointer is on the card.
        c.addEventListener("pointerenter", function () { page.hover = c; slide(c); });
        c.addEventListener("pointerleave", function () { if (page.hover === c) page.hover = null; still(c); });
        return c;
    }

    // MarqueeLabel's slide (Controls/MarqueeLabel.cs 146-186): a text too
    // long for its room waits 0.6 s, slides to its end at 40 pixels a
    // second, waits 1.5 s and slides back, over and over. Reduced motion
    // keeps it trimmed, and so does the page standing behind another
    // window (AmbientMotionProbe), as the tooltip carries the whole text.
    function slide(card) {
        var label = card.querySelector(".home-preset");
        if (!label || label.classList.contains("sliding")) return;
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.hidden || !document.hasFocus()) return;
        var overflow = label.scrollWidth - label.clientWidth;
        if (overflow < 1) return;
        var run = label.firstChild;
        // The moving copy stands where its text starts, a Latin name at the
        // left edge and an Arabic or Hebrew one at the right, in a page of
        // either direction, and slides toward its end (MarqueeLabel.cs
        // 122-129).
        var own = window.BoxPageText.firstStrong(run.textContent);
        var rtl = own ? own === "rtl" : getComputedStyle(label).direction === "rtl";
        var to = rtl ? overflow : -overflow;
        var travel = overflow / 40 * 1000, atEnd = 600 + travel, leaveEnd = atEnd + 1500, total = leaveEnd + travel;
        label.classList.add("sliding", rtl ? "slide-rtl" : "slide-ltr");
        label.slide = run.animate([
            { transform: "translateX(0)", offset: 0 },
            { transform: "translateX(0)", offset: 600 / total },
            { transform: "translateX(" + to + "px)", offset: atEnd / total },
            { transform: "translateX(" + to + "px)", offset: leaveEnd / total },
            { transform: "translateX(0)", offset: 1 }
        ], { duration: total, iterations: Infinity, easing: "linear" });
    }

    function still(card) {
        var label = card && card.querySelector(".home-preset");
        if (!label) return;
        if (label.slide) { label.slide.cancel(); label.slide = null; }
        label.classList.remove("sliding", "slide-ltr", "slide-rtl");
    }

    window.addEventListener("blur", function () { still(page.hover); });
    window.addEventListener("focus", function () { if (page.hover && page.hover.isConnected) slide(page.hover); });

    // The picture on a card's stage (HomePage.xaml 220-330, 1105-1123 and
    // 1280-1297; DashboardViewModel.cs 2332-2530; InputService.cs
    // 4346-4388): what the controller's own page shows for its preset. That
    // is the model while the page shows the 3D view, and the 2D art while it
    // shows the 2D view. A model that cannot be drawn leaves the 2D art, and
    // a controller with neither shows its type's symbol.
    //
    // A model's picture is its still (BoxModel3D.still, after
    // ControllerStill and StagePictures.MakeStill), which holds no graphics
    // context. While the controller forges, the model itself stands in the
    // still's place and moves (CardLiveStage, HomePage.xaml 269-289): only a
    // forging card holds a context. The still shows until the model has
    // drawn, and again if the model is lost.
    //
    // A picture outlives its card's redraws: a card is drawn again when what
    // it is drawn from changes, Auto can draw both sizes of card to measure,
    // and a model must load once and leave no graphics context behind. Each
    // draw claims the pictures it shows and lets the others go.
    //
    // Which picture a card shows is worked out here from the slot's pad
    // (artOf), since the box draws no model and its summary's HasPicture
    // tells of its 2D art alone.

    var pictures = {};                  // pad index to the picture on its card
    var noModel = {};                   // models that would not draw since the last graph
    var drawGen = 0;

    // What is held on a slot's controller (StagePose, LiveStage.cs 16-20):
    // the sticks' raw axes, the triggers' pulls, the names of the buttons
    // held and a finger on a stick's top. The box sends the buttons as one
    // bit for each role of ButtonRoles, the first role the lowest
    // (ControllerModelView.xaml.cs 713-723).
    var REST = { leftX: 0, leftY: 0, rightX: 0, rightY: 0, leftPull: 0, rightPull: 0, held: [], leftTouch: false, rightTouch: false };

    function poseOf(p) {
        if (!p || typeof p !== "object") return REST;
        var bits = +p.Held || 0, held = [];
        if (bits) BoxModel3D.buttonRoles.forEach(function (role, i) {
            if (Math.floor(bits / Math.pow(2, i)) % 2 === 1) held.push(role);
        });
        return { leftX: +p.LeftX || 0, leftY: +p.LeftY || 0, rightX: +p.RightX || 0, rightY: +p.RightY || 0,
            leftPull: +p.LeftPull || 0, rightPull: +p.RightPull || 0, held: held,
            leftTouch: p.LeftTouch === true, rightTouch: p.RightTouch === true };
    }

    function can3D() { return !!(window.BoxModel3D && BoxModel3D.supported()); }

    // PictureOf (InputService.cs 4361-4380): the model's still in the 3D
    // view, and the 2D art in the 2D view or where the model cannot be
    // drawn. A model waits for the colorways' list, which names its bundle.
    function pictureChoice(art) {
        if (!art) return null;
        if (art.pending) return { kind: "wait", key: "" };
        if (art.mode !== "2d" && can3D()) {
            var key = BoxModel3D.colorwayKey(art.model, art.appearances);
            if (key === null) return { kind: "wait", key: "" };
            if (!noModel[key]) return { kind: "3d", key: key };
        }
        return art.flat === null ? null : { kind: "2d", key: String(art.flat), flat: art.flat };
    }

    function pictureFor(slot) {
        var choice = pictureChoice(slot.art);
        if (!choice) return null;
        var id = choice.kind + "|" + choice.key;
        var rec = pictures[slot.pad];
        if (rec && rec.id !== id) { dropPicture(rec); rec = null; }
        if (!rec) rec = pictures[slot.pad] = makePicture(slot.pad, choice, id);
        rec.gen = drawGen;
        rec.forging = slot.heat === "Forging";
        posePicture(slot.pad);
        live(rec);
        return rec;
    }

    // The card's picture takes what is held on its controller, which the
    // box tells as the summary's StagePose while the picture moves
    // (DashboardViewModel.cs 2475-2526). Nothing reads a controller that
    // does not forge (HomePage.xaml 311-315), so its picture stands at rest.
    function posePicture(pad) {
        var rec = pictures[pad], summary = summaries[pad];
        if (rec) setPose(rec, rec.forging && summary ? poseOf(summary.StagePose) : REST);
    }

    function makePicture(pad, choice, id) {
        var rec = { id: id, pad: pad, kind: choice.kind, key: choice.key, el: h("div", "home-picture-art"),
            still: null, img: null, model: null, clip: null, canvas: null, liveLost: false, forging: false,
            art: null, layers: null, pose: REST, shown: false, room: null, observer: null, dropped: false, gen: drawGen };
        // Hidden until it is drawn, so it never shows half made.
        rec.el.style.visibility = "hidden";
        if (choice.kind === "3d") {
            rec.img = h("img", "home-still");
            rec.img.alt = "";
            rec.img.draggable = false;
            rec.el.appendChild(rec.img);
            BoxModel3D.still(choice.key, function (s) {
                if (rec.dropped) return;
                rec.still = s;
                rec.img.src = s.url;
                var decoded = rec.img.decode ? rec.img.decode().catch(function () { }) : Promise.resolve();
                decoded.then(function () {
                    if (rec.dropped) return;
                    arrive(rec);
                    live(rec);
                });
            }, function () {
                if (rec.dropped) return;
                noModel[choice.key] = true;
                redraw();
            });
        } else if (choice.kind === "2d") {
            var art = padforge.model.byId(choice.flat);
            rec.art = h("div", "home-flat");
            rec.el.appendChild(rec.art);
            rec.flat = { width: art.Width, height: art.Height, travel: art.StickTravel };
            rec.layers = art.Layers.map(function (l) { return drawLayer(rec, l); });
            placeFlat(rec);
            poseFlat(rec);
            Promise.all(rec.layers.map(function (l) {
                return l.img.decode ? l.img.decode().catch(function () { }) : null;
            })).then(function () { if (!rec.dropped) arrive(rec); });
        }
        // The model and the art follow their box's size, as the pad page's
        // pictures do (pad-mappings.js, View and its refit). The still is an
        // image that fits its box itself.
        if (window.ResizeObserver && choice.kind !== "wait") {
            rec.observer = new ResizeObserver(function () {
                if (rec.dropped) return;
                if (rec.model) placeLive(rec);
                else if (rec.flat) placeFlat(rec);
            });
            rec.observer.observe(rec.el);
        }
        return rec;
    }

    // The model in the still's place while the controller forges
    // (ShowsLiveModel, DashboardViewModel.cs 2447-2473): once the still is
    // made, where the computer draws 3D with its graphics card
    // (LiveStage.DrawsIn3D, BoxModel3D.drawsIn3D). In software the card
    // keeps its still. The model takes the still's camera and no drag. A
    // model that is lost leaves the still for as long as the card keeps
    // this picture, since another context in its place could cost a card
    // its own.
    function live(rec) {
        var wants = rec.kind === "3d" && rec.forging && !!rec.still && !rec.liveLost && !rec.dropped
            && can3D() && BoxModel3D.drawsIn3D();
        if (!wants) {
            dropLive(rec);
            return;
        }
        if (rec.model) return;
        rec.clip = h("div", "home-live");
        rec.clip.style.visibility = "hidden";
        rec.canvas = h("canvas");
        rec.clip.appendChild(rec.canvas);
        rec.el.appendChild(rec.clip);
        var model = BoxModel3D.create(rec.canvas, rec.key, {
            ready: function () {
                if (rec.model !== model) return;
                rec.clip.style.visibility = "";
                rec.el.classList.add("moving");
            },
            failed: function () {
                if (rec.model !== model) return;
                rec.liveLost = true;
                dropLive(rec);
            }
        });
        rec.model = model;
        model.pose(rec.pose);
        placeLive(rec);
    }

    function dropLive(rec) {
        if (!rec.model) return;
        rec.model.dispose();
        rec.model = null;
        if (rec.clip && rec.clip.parentNode) rec.clip.parentNode.removeChild(rec.clip);
        rec.clip = rec.canvas = null;
        rec.el.classList.remove("moving");
    }

    // LiveStage.ArrangeOverride (Controls/LiveStage.cs 152-172): the
    // still's box in the room, as an image fit whole and centered takes it
    // (HeldGlow.PictureBox, HeldGlow.cs 59-68), and the model's whole
    // drawing at the size that puts the piece the still was cut from on
    // that box, clipped to it. The canvas has the drawing's shape before
    // the model first draws, since the still's camera fills the canvas's
    // shape. A room with no size yet leaves the canvas with none, and the
    // model waits to draw.
    function placeLive(rec) {
        var s = rec.still, rw = rec.el.clientWidth, rh = rec.el.clientHeight;
        if (!s || !rec.clip) return;
        var box = pictureBox(rw, rh, s.width, s.height);
        var width = box ? box.w / s.cut.width : 0;
        var height = width * BoxModel3D.drawHeight / BoxModel3D.drawWidth;
        var c = rec.clip.style, k = rec.canvas.style;
        c.left = (box ? box.x : 0) + "px";
        c.top = (box ? box.y : 0) + "px";
        c.width = (box ? box.w : 0) + "px";
        c.height = (box ? box.h : 0) + "px";
        k.left = -s.cut.x * width + "px";
        k.top = -s.cut.y * height + "px";
        k.width = width + "px";
        k.height = height + "px";
        rec.model.resize();
    }

    function pictureBox(rw, rh, pw, ph) {
        if (!(rw > 0) || !(rh > 0) || !(pw > 0) || !(ph > 0)) return null;
        var scale = Math.min(rw / pw, rh / ph), w = pw * scale, hh = ph * scale;
        return { x: (rw - w) / 2, y: (rh - hh) / 2, w: w, h: hh };
    }

    // The 2D art's layers (LiveArtStage.OnRender, Controls/LiveArtStage.cs
    // 62-119): each layer's own picture at its place on the card's picture,
    // in the box the picture takes in the room, clipped to it. The art's
    // places are in the picture's units, so each goes in as a share of its
    // size. A trigger's art and a button's are drawn from what is held, and
    // at rest they show nothing.
    function drawLayer(rec, l) {
        var img = h("img");
        img.alt = "";
        img.draggable = false;
        if (typeof l.Picture === "string") img.src = l.Picture;
        img.style.left = 100 * l.X / rec.flat.width + "%";
        img.style.top = 100 * l.Y / rec.flat.height + "%";
        img.style.width = 100 * l.Width / rec.flat.width + "%";
        img.style.height = 100 * l.Height / rec.flat.height + "%";
        rec.art.appendChild(img);
        return { img: img, kind: l.Kind, left: l.Left === true, width: l.Width, height: l.Height,
            role: l.Bit >= 0 ? BoxModel3D.buttonRoles[l.Bit] : null };
    }

    function placeFlat(rec) {
        var box = pictureBox(rec.el.clientWidth, rec.el.clientHeight, rec.flat.width, rec.flat.height);
        if (!box) return;
        var a = rec.art.style;
        a.left = box.x + "px";
        a.top = box.y + "px";
        a.width = box.w + "px";
        a.height = box.h + "px";
    }

    // StickTouchOpacity (ControllerModel2DView.xaml.cs 866).
    var STICK_TOUCH = 0.4;

    // A stick's art shifts with the stick, up on the stick being up on the
    // picture, and its click art, which lies on the cap, moves with it. A
    // trigger's fills from the bottom with the pull. A held button shows its
    // pressed art, a stick's click art whole while clicked and faint while a
    // finger is on the stick's top.
    function poseFlat(rec) {
        var p = rec.pose, travel = rec.flat.travel;
        rec.layers.forEach(function (l) {
            var st = l.img.style;
            if (l.kind === "Stick" || l.kind === "StickClick") {
                var x = (l.left ? p.leftX : p.rightX) / 32767 * travel, y = -(l.left ? p.leftY : p.rightY) / 32767 * travel;
                st.transform = x || y ? "translate(" + 100 * x / l.width + "%, " + 100 * y / l.height + "%)" : "";
            }
            if (l.kind === "Trigger") {
                var pull = Math.max(0, Math.min(1, l.left ? p.leftPull : p.rightPull));
                st.visibility = pull > 0 ? "" : "hidden";
                st.clipPath = "inset(" + 100 * (1 - pull) + "% 0 0 0)";
            } else if (l.kind === "Button" || l.kind === "StickClick") {
                var held = p.held.indexOf(l.role) >= 0;
                var touched = !held && l.kind === "StickClick" && (l.left ? p.leftTouch : p.rightTouch);
                st.visibility = held || touched ? "" : "hidden";
                st.opacity = touched ? String(STICK_TOUCH) : "";
            }
        });
    }

    // Appear (Controls/Appear.cs): when a card's picture first arrives, the
    // picture's box rises from clear to its own opacity over 200 ms on
    // QuadraticEase's ease out, which is the curve cubic-bezier(1/3, 2/3,
    // 2/3, 1). Not with motion reduced. PadForge keeps a picture once made,
    // so one that comes back when the card is drawn anew, or when Home shows
    // again, does not fade.
    var arrived = {};

    function arrive(rec) {
        if (rec.shown) return;
        rec.shown = true;
        rec.el.style.visibility = "";
        var room = rec.room, key = rec.pad + "|" + rec.id, again = arrived[key];
        arrived[key] = true;
        if (!again && room && room.isConnected && room.animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches)
            room.animate([{ opacity: 0, offset: 0 }], { duration: 200, easing: "cubic-bezier(0.3333, 0.6667, 0.6667, 1)" });
    }

    function setPose(rec, p) {
        if (rec.pose === p) return;
        rec.pose = p;
        if (rec.model) rec.model.pose(p);
        else if (rec.flat) poseFlat(rec);
    }

    function dropPicture(rec) {
        rec.dropped = true;
        if (rec.observer) rec.observer.disconnect();
        dropLive(rec);
        if (rec.el.parentNode) rec.el.parentNode.removeChild(rec.el);
        if (pictures[rec.pad] === rec) delete pictures[rec.pad];
    }

    function sweepPictures(all) {
        Object.keys(pictures).forEach(function (pad) {
            var rec = pictures[pad];
            if (all || rec.gen !== drawGen) dropPicture(rec);
        });
    }

    function redraw() {
        page.dirty = true;
        if (page.root && !page.root.hidden) refresh();
    }

    // MakeGray (StagePictures.cs 397-421) takes each pixel's brightness by
    // the television weights in 256ths: 77 red, 150 green, 29 blue. The
    // card lays that gray copy under the picture's own colors at 0.1 at
    // rest and 0.6 while waiting (HomePage.xaml 238-267). Where the picture
    // is opaque the two make one mix, the colors at that share and the gray
    // at the rest, which one color matrix gives in sRGB as WPF mixes them.
    function grayFilters() {
        if (document.getElementById("home-gray-cold")) return;
        var NS = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(NS, "svg");
        svg.setAttribute("width", "0");
        svg.setAttribute("height", "0");
        svg.setAttribute("aria-hidden", "true");
        svg.style.position = "absolute";
        [["home-gray-cold", 0.1], ["home-gray-wait", 0.6]].forEach(function (f) {
            var filter = document.createElementNS(NS, "filter");
            filter.setAttribute("id", f[0]);
            filter.setAttribute("color-interpolation-filters", "sRGB");
            var matrix = document.createElementNS(NS, "feColorMatrix");
            matrix.setAttribute("type", "matrix");
            matrix.setAttribute("values", grayMix(f[1]));
            filter.appendChild(matrix);
            svg.appendChild(filter);
        });
        document.body.appendChild(svg);
    }

    function grayMix(color) {
        var weights = [77 / 256, 150 / 256, 29 / 256], rows = [];
        for (var r = 0; r < 3; r++) {
            rows.push(weights.map(function (w, c) { return ((1 - color) * w + (c === r ? color : 0)).toFixed(5); }).join(" ") + " 0 0");
        }
        rows.push("0 0 0 1 0");
        return rows.join(" ");
    }

    // The stage: the picture, or the type's symbol while there is none. It
    // opens the controller's page for the keyboard and a screen reader, as
    // a click anywhere on the card does for the pointer, and is named for
    // the controller, in the words of its name's block.
    function stage(slot, size) {
        var st = h("div", "home-stage");
        st.tabIndex = 0;
        st.setAttribute("role", "button");
        st.setAttribute("aria-label", W.Dashboard_SlotCard_Configure + ": " + (TYPE_NAMES[slot.type] || slot.type) + " #" + slot.inst);
        st.addEventListener("keydown", function (e) {
            if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openSlot(slot, true); }
        });
        st.appendChild(h("div", "home-stage-floor"));
        st.appendChild(h("div", "home-stage-cool"));
        // The picture's box holds the picture, or the symbol where there is
        // none to come (HasPicture). While a picture is coming it is empty.
        var room = h("div", "home-picture");
        // Left to right in any language (1105 and 1280).
        room.dir = "ltr";
        var rec = measuring ? null : pictureFor(slot);
        if (rec) {
            grayFilters();
            rec.room = room;
            room.appendChild(rec.el);
        } else {
            var sym = h("div", "home-stage-symbol");
            sym.appendChild(Icons.type(TYPE_KEYS[slot.type], size));
            room.appendChild(sym);
        }
        st.appendChild(room);
        return st;
    }

    // SlotTypeTile: a click opens the type bar centered under the whole
    // card (TypeChip_Click, HomePage.xaml.cs 207-222, then ShowTypeBar with
    // PlacementMode.Bottom, MainWindow.xaml.cs 2505-2506 and 5641-5653).
    function typeTile(slot, card, size, iconSize) {
        var b = h("button", "home-type-tile");
        b.type = "button";
        b.setAttribute("aria-label", TYPE_NAMES[slot.type] || slot.type);
        b.appendChild(Icons.type(TYPE_KEYS[slot.type], iconSize));
        b.addEventListener("click", function (e) {
            e.stopPropagation();
            if (page.view && page.view.can) S.openTypeBar(b.closest(".home-card") || card, slot.pad, b, "bottom");
        });
        return b;
    }

    function nameBlock(slot) {
        var block = h("div", "home-name-block");
        var l = h("div", "home-name-line");
        l.appendChild(h("span", "home-type-name", TYPE_NAMES[slot.type] || slot.type));
        l.appendChild(h("span", "home-type-num", "#" + slot.inst));
        block.appendChild(l);
        var preset = h("div", "home-preset");
        if (slot.preset) preset.title = slot.preset;
        // The name trims, so under a right-to-left language a name with no
        // Hebrew or Arabic letter reads left to right in its place, as
        // TextDirection flips MarqueeLabel's resting copy (TextDirection.cs
        // 300-302 and 349-369).
        if (document.documentElement.dir === "rtl" && window.BoxPageText.wouldFlip(slot.preset, true)) {
            preset.dir = "ltr";
            preset.style.textAlign = "right";
        }
        preset.appendChild(h("span", "home-preset-run", slot.preset));
        block.appendChild(preset);
        return block;
    }

    // The power pill (StateToggleButton with the StatePill look): a click
    // turns the controller on or off against the saved state, which the box
    // inverts (PowerToggle_Click, HomePage.xaml.cs 191-205, then
    // MainWindow.xaml.cs 2480-2484).
    function power(slot, round) {
        var tag = slot.can ? "button" : "span";
        var p = h(tag, "state-pill home-power" + (round ? " round" : "") + (slot.heat === "Forging" ? " forging" : slot.heat === "Waiting" ? " waiting" : "") + (slot.can ? " can" : ""));
        if (slot.can) {
            p.type = "button";
            p.title = round ? slot.word : W.Home_Card_Power;
            p.setAttribute("aria-pressed", String(slot.enabled));
            // Its name and what it says of the state (1014-1015, 1343-1344).
            p.setAttribute("aria-label", W.Common_Enabled);
            p.setAttribute("aria-description", slot.word);
            p.addEventListener("click", function (e) {
                e.stopPropagation();
                call("SlotEnabledToggled", { PadIndex: slot.pad });
            });
        } else if (round) {
            p.title = slot.word;
        }
        var f = Icons.flame(round ? 12.5 : 11.5, slot.heat === "Forging" ? "lit" : slot.heat === "Waiting" ? "cooling" : "cold", 1.2);
        if (slot.initializing) f.classList.add("flash");
        p.appendChild(f);
        if (!round) {
            var word = p.appendChild(polite(h("span", "home-power-word", slot.word)));   // 1021
            // Cut short, the word is its own tooltip (IsPillCut).
            word.addEventListener("pointerenter", function () {
                if (word.scrollWidth > word.clientWidth) word.title = word.textContent;
                else word.removeAttribute("title");
            });
        }
        return p;
    }

    // The delete button: one click, no question (HomePage.xaml.cs 180-189).
    // DeleteSlotRequested runs DeleteSlotDeferred (MainWindow.xaml.cs 2477).
    function closeButton(slot, size, icon) {
        var b = button("card-close home-close", null);
        b.title = W.Main_DeleteVC;
        b.setAttribute("aria-label", W.Main_DeleteVC);
        b.appendChild(line("close", icon, 1.8));
        b.addEventListener("click", function (e) {
            e.stopPropagation();
            call("DeleteSlotDeferred", { PadIndex: slot.pad });
        });
        return b;
    }

    // A device's line on a card (DrivenByRow, DeviceLight, DeviceNameText).
    function deviceRow(d, compact, note) {
        var r = h("div", "home-device" + (compact ? " home-first-device" : ""));
        var light = h("span", "home-light" + (d.online ? "" : " offline") + (d.sending ? " sending" : ""));
        if (d.sending) light.title = W.Home_Device_Sending;
        r.appendChild(light);
        r.boxLight = light;
        // The compact card's KindIcon at 13, in the quiet text color.
        var kind = compact ? kindIcon(d.glyph, d.kind, 13) : null;
        if (kind) {
            kind.classList.add("home-device-kind");
            r.appendChild(kind);
        }
        r.appendChild(h("span", "home-device-name" + (d.online ? "" : " offline"), d.name));
        if (compact) {
            if (note) r.appendChild(h("span", "home-device-note", note));
        } else if (d.online) {
            if (d.bluetooth) {
                var bt = line("bluetooth", 13, 2);
                bt.classList.add("home-device-bt");
                r.appendChild(bt);
            }
            if (d.battery) r.appendChild(h("span", "home-device-battery" + (d.low ? " low" : ""), d.battery));
        } else {
            r.appendChild(h("span", "home-device-off", W.Home_Device_NotConnected));
        }
        return r;
    }

    // The stage chips (StageChipTemplate). The stick and the trigger are
    // PadForge's Zacksly shapes. Gyro and lighting take PadForge's own line
    // icons of the controller page's Motion and Lights sections. Touchpad
    // and audio take the Fluent icons that stand in for their Segoe MDL2
    // Assets glyphs, EFA5 and E767 (InputService.cs 4698-4705).
    function chips(slot) {
        var row = h("div", "home-chips");
        slot.stages.forEach(function (st, i) {
            var icon = st.kind === "Sticks" ? Icons.shape(Icons.STICK, 14)
                : st.kind === "Triggers" ? Icons.shape(TRIGGER, 14)
                : st.kind === "Gyro" ? line("sectionMotion", 14, 1.8)
                : st.kind === "Lighting" ? line("sectionLights", 14, 1.8)
                : st.kind === "Touchpad" ? UI.symbol("Tablet24", 14)
                : st.kind === "Audio" ? UI.symbol("Speaker224", 14) : null;
            if (!icon) return;
            var chip = h("span", "home-chip" + (st.hot ? " hot" : ""));
            chip.boxStage = i;
            if (st.summary) chip.title = st.summary;
            chip.appendChild(icon);
            row.appendChild(chip);
        });
        return row;
    }

    // SlotCardDetailed.
    function detailedCard(slot) {
        var c = cardShell(slot, false);
        var head = h("div", "home-card-head");
        head.appendChild(typeTile(slot, c, 34, 20));
        head.appendChild(nameBlock(slot));
        head.appendChild(power(slot, false));
        if (slot.can) head.appendChild(closeButton(slot, 32, 15));
        c.appendChild(head);

        var body = h("div", "home-card-body");
        body.appendChild(stage(slot, 76));
        var driven = h("div", "home-driven");
        driven.appendChild(h("div", "home-stat-label", W.Pad_DrivenBy));
        if (slot.devices.length) {
            slot.devices.forEach(function (d, i) {
                var r = deviceRow(d, false);
                r.boxDevice = i;
                driven.appendChild(r);
            });
        } else {
            driven.appendChild(h("div", "home-none", W.Mapping_NoDeviceMapped));
            if (slot.can) {
                var add = button("home-add-device", null);
                add.appendChild(line("plus", 13, 2));
                add.appendChild(document.createTextNode(W.Pad_AddDevice));
                // AddDeviceRequested (HomePage.xaml.cs 177-178): the Devices
                // page (MainWindow.xaml.cs 2467).
                add.addEventListener("click", function (e) {
                    e.stopPropagation();
                    S.go("#/devices");
                });
                driven.appendChild(add);
            }
        }
        var hint = polite(h("div", "home-wait-hint", slot.hint));   // 1165
        hint.hidden = !slot.hint;
        driven.appendChild(hint);
        var foot = h("div", "home-card-foot");
        foot.appendChild(chips(slot));
        foot.appendChild(h("span", "home-counts", slot.mapped + W.Dashboard_Mapped + slot.connected + W.Dashboard_Connected));
        driven.appendChild(foot);
        body.appendChild(driven);
        c.appendChild(body);
        return c;
    }

    // SlotCardCompact.
    function compactCard(slot) {
        var c = cardShell(slot, true);
        c.appendChild(stage(slot, 56));
        var body = h("div", "home-card-body");
        var head = h("div", "home-card-head");
        head.appendChild(typeTile(slot, c, 30, 17));
        head.appendChild(nameBlock(slot));
        head.appendChild(power(slot, true));
        body.appendChild(head);
        if (slot.first) {
            var first = deviceRow(slot.first, true, slot.firstNote);
            first.boxDevice = "first";
            body.appendChild(first);
        }
        else body.appendChild(h("div", "home-none", W.Mapping_NoDeviceMapped));
        var foot = h("div", "home-card-foot");
        foot.appendChild(chips(slot));
        if (slot.can) foot.appendChild(closeButton(slot, 28, 14));
        body.appendChild(foot);
        c.appendChild(body);
        return c;
    }

    // AddControllerCard: the plus and the words in a dashed outline, which
    // opens Add a Controller.
    function addCard(view) {
        var b = h("button", "home-add");
        b.type = "button";
        var NS = "http://www.w3.org/2000/svg";
        var svg = document.createElementNS(NS, "svg");
        svg.setAttribute("class", "dash");
        svg.setAttribute("aria-hidden", "true");
        var rect = document.createElementNS(NS, "rect");
        rect.setAttribute("x", "0.5");
        rect.setAttribute("y", "0.5");
        rect.setAttribute("width", "calc(100% - 1px)");
        rect.setAttribute("height", "calc(100% - 1px)");
        rect.setAttribute("rx", "12");
        svg.appendChild(rect);
        b.appendChild(svg);
        b.appendChild(line("plus", 22, 1.7));
        b.appendChild(h("span", null, W.Main_AddController));
        b.addEventListener("click", function () { S.openAddController(b); });
        return b;
    }

    // Opening and moving the cards (HomePage.xaml.cs 280-651). A press that
    // moves past the drag distance starts a drag. A press that does not
    // opens the controller. The drag hides the card, a copy follows the
    // pointer, and the drop swaps with the card under the middle of it, or
    // inserts before or after a card at its outer quarters, inside the
    // card's own type.
    var DRAG_DISTANCE = 4;   // SystemParameters.MinimumHorizontalDragDistance, Windows' default

    function pressCard(e, card, slot) {
        if (e.button !== 0 || e.target.closest("button")) return;
        var start = { x: e.clientX, y: e.clientY };
        var dragging = false;
        card.setPointerCapture(e.pointerId);
        function move(ev) {
            if (!dragging) {
                if (!page.view || !page.view.can) return;
                if (Math.abs(ev.clientX - start.x) <= DRAG_DISTANCE && Math.abs(ev.clientY - start.y) <= DRAG_DISTANCE) return;
                dragging = beginDrag(card, slot, start);
                if (!dragging) return;
            }
            updateDrag(ev.clientX, ev.clientY);
        }
        function up(ev) {
            finish();
            if (dragging) endDrag(false);
            else if (ev.type === "pointerup") openSlot(slot, false);
        }
        function key(ev) {
            if (ev.key === "Escape" && dragging) { finish(); endDrag(true); }
        }
        function lost() {
            finish();
            if (dragging) endDrag(true);
        }
        function finish() {
            card.removeEventListener("pointermove", move);
            card.removeEventListener("pointerup", up);
            card.removeEventListener("lostpointercapture", lost);
            document.removeEventListener("keydown", key, true);
        }
        card.addEventListener("pointermove", move);
        card.addEventListener("pointerup", up);
        card.addEventListener("lostpointercapture", lost);
        document.addEventListener("keydown", key, true);
    }

    function cardBounds() {
        return Array.prototype.map.call(page.grid.querySelectorAll(".home-card"), function (el) {
            var r = el.getBoundingClientRect();
            return { el: el, pad: +el.getAttribute("data-pad"), type: el.getAttribute("data-type"),
                left: r.left, right: r.right, top: r.top, bottom: r.bottom };
        });
    }

    function beginDrag(card, slot, start) {
        var cards = cardBounds();
        var pos = -1;
        cards.forEach(function (c, i) { if (c.pad === slot.pad) pos = i; });
        if (pos < 0) return false;
        var r = card.getBoundingClientRect();
        var ghost = card.cloneNode(true);
        ghost.classList.add("home-ghost");
        ghost.style.width = r.width + "px";
        ghost.style.height = r.height + "px";
        document.body.appendChild(ghost);
        var insert = h("div", "home-insert");
        insert.hidden = true;
        page.grid.style.position = "relative";
        page.grid.appendChild(insert);
        card.classList.add("dragging");
        page.drag = { card: card, pad: slot.pad, type: slot.type, pos: pos, ghost: ghost, insert: insert,
            grab: { x: start.x - r.left, y: start.y - r.top }, swap: -1, drop: -1, picture: null };
        // A copied canvas is blank: the picture itself rides in the copy
        // and goes back to its card at the drop.
        var rec = pictures[slot.pad], copy = ghost.querySelector(".home-picture");
        if (rec && rec.room && copy) {
            copy.textContent = "";
            copy.appendChild(rec.el);
            page.drag.picture = rec;
        }
        return true;
    }

    function updateDrag(x, y) {
        var d = page.drag;
        d.ghost.style.left = (x - d.grab.x) + "px";
        d.ghost.style.top = (y - d.grab.y) + "px";
        var cards = cardBounds();
        if (cards.length < 2) return;
        var isSwap = false, swapAt = -1, drop = -1;
        for (var i = 0; i < cards.length; i++) {
            var c = cards[i];
            if (x >= c.left && x <= c.right && y >= c.top && y <= c.bottom) {
                var edge = (c.right - c.left) * 0.25;
                if (i !== d.pos) {
                    if (x < c.left + edge) drop = i;
                    else if (x > c.right - edge) drop = i + 1;
                    else { isSwap = true; swapAt = i; }
                } else {
                    drop = d.pos;
                }
                break;
            }
        }
        if (!isSwap && drop < 0) {
            var best = Infinity;
            drop = cards.length;
            cards.forEach(function (c, i) {
                var dy = Math.max(0, Math.max(c.top - y, y - c.bottom));
                var dl = Math.hypot(c.left - x, dy), dr = Math.hypot(c.right - x, dy);
                if (dl < best) { best = dl; drop = i; }
                if (dr < best) { best = dr; drop = i + 1; }
            });
        }
        if (isSwap && cards[swapAt].type !== d.type) isSwap = false;
        if (!isSwap && drop >= 0 && !(drop > 0 && cards[drop - 1].type === d.type) && !(drop < cards.length && cards[drop].type === d.type)) drop = -1;
        cards.forEach(function (c) { c.el.classList.remove("swap-target"); });
        d.swap = isSwap ? cards[swapAt].pad : -1;
        d.drop = isSwap ? -1 : drop;
        if (isSwap) {
            cards[swapAt].el.classList.add("swap-target");
            d.insert.hidden = true;
            return;
        }
        if (drop < 0 || drop === d.pos || drop === d.pos + 1) { d.insert.hidden = true; return; }
        var lx, top, bottom;
        if (drop <= 0) { lx = cards[0].left - 2; top = cards[0].top; bottom = cards[0].bottom; }
        else if (drop >= cards.length) { var last = cards[cards.length - 1]; lx = last.right + 2; top = last.top; bottom = last.bottom; }
        else {
            var prev = cards[drop - 1], next = cards[drop];
            if (Math.abs(prev.top - next.top) < 10) { lx = (prev.right + next.left) / 2; top = Math.min(prev.top, next.top); bottom = Math.max(prev.bottom, next.bottom); }
            else { lx = prev.right + 2; top = prev.top; bottom = prev.bottom; }
        }
        var g = page.grid.getBoundingClientRect();
        d.insert.hidden = false;
        d.insert.style.left = (lx - g.left - 1.5) + "px";
        d.insert.style.top = (top - g.top) + "px";
        d.insert.style.height = (bottom - top) + "px";
    }

    function endDrag(cancel) {
        var d = page.drag;
        page.drag = null;
        if (d.picture && !d.picture.dropped && d.picture.room) d.picture.room.appendChild(d.picture.el);
        d.ghost.remove();
        d.insert.remove();
        d.card.classList.remove("dragging");
        Array.prototype.forEach.call(page.grid.querySelectorAll(".swap-target"), function (el) { el.classList.remove("swap-target"); });
        // SlotSwapRequested and SlotMoveRequested run their handlers' lines
        // (MainWindow.xaml.cs 2508-2518) as the root's calls of those names.
        if (!cancel) {
            if (d.swap >= 0) {
                call("SlotSwapRequested", { PadIndexA: d.pad, PadIndexB: d.swap });
            } else if (d.drop >= 0) {
                var target = d.drop <= d.pos ? d.drop : d.drop <= d.pos + 1 ? d.pos : d.drop - 1;
                if (target !== d.pos) {
                    // The group-local place (HomePage.xaml.cs 625-645).
                    var cards = cardBounds(), startOfGroup = -1;
                    for (var i = 0; i < cards.length; i++) if (cards[i].type === d.type) { startOfGroup = i; break; }
                    if (startOfGroup >= 0) call("SlotMoveRequested", { SourcePadIndex: d.pad, TargetVisualPos: target - startOfGroup });
                }
            }
        }
        if (page.pending) { page.pending = false; refresh(); }
    }

    // The columns follow the page's width at once. Auto measures again when
    // the page changes size (Cards.cs waits 120 ms for the size to settle).
    // The page's outer box is watched, which a scroll bar coming or going
    // leaves alone.
    var resizeTimer = null;
    var sized = window.ResizeObserver ? new ResizeObserver(function () {
        if (!page.root || page.root.hidden) return;
        if (page.grid && page.grid.isConnected) setColumns(page.grid, page.grid.classList.contains("compact"));
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(function () {
            if (page.root && !page.root.hidden && page.view && page.view.slots.length && page.view.homeCards === HOME_CARDS.Auto) {
                page.dirty = true;
                refresh();
            }
        }, 120);
    }) : null;

    // The graph: on each new one, and when a member that holds objects the
    // page reads changes, follow the objects the page reads again. Of a
    // pad, the page reads only what a card's picture is drawn from (artOf),
    // since the pad's input changes many times a second.
    var HOLDERS = { Live: 1, Pads: 1, Engine: 1, Slots: 1, Devices: 1, MappedDevices: 1, StageLedger: 1, FirstDevice: 1, Main: 1 };
    var PICTURE_MEMBERS = ["ProfileId", "OutputType", "Model3DAppearances"];
    var stops = [];
    var summaries = {};                 // pad index to the slot's summary
    function follow(root) {
        stops.forEach(function (stop) { stop(); });
        stops = [];
        if (root && root.$id !== undefined) {
            stops.push(padforge.model.on(root, "*", function (value, prop) {
                if (prop in HOLDERS) schedule(true);
                // A shell file changed: the cards that show one get new
                // pictures (MainWindow.xaml.cs 567-573). The pad's store
                // names the file as before, so no member of the view tells.
                if (prop === "Shells") redraw();
            }));
        }
        ((root && root.Pads) || []).forEach(function (p) {
            if (!p || p.$id === undefined) return;
            PICTURE_MEMBERS.forEach(function (m) { stops.push(padforge.model.on(p, m, function () { schedule(false); })); });
        });
        // A switch between the 3D view and the 2D one gives the cards the
        // other picture now (MainWindow.xaml.cs 645-646).
        var main = root && root.Main, settings = main && main.Settings;
        if (main && main.$id !== undefined) stops.push(padforge.model.on(main, "Settings", function () { schedule(true); }));
        if (settings && settings.$id !== undefined) stops.push(padforge.model.on(settings, "Use2DControllerView", function () { schedule(false); }));
        // An extra that binds an object of its own.
        (S.extrasOffered ? S.extrasOffered() : []).forEach(function (x) {
            if (x.of) stops.push(padforge.model.on(x.of(), "*", function () { schedule(false); }));
        });
        var live = root && root.Live;
        summaries = {};
        ((live && live.Slots) || []).forEach(function (s) { if (s && s.PadIndex >= 0) summaries[s.PadIndex] = s; });
        if (live) {
            var objs = [live, live.Engine].concat(live.Slots || [], live.Devices || []);
            (live.Slots || []).forEach(function (s) { if (s) objs = objs.concat(s.MappedDevices || [], s.StageLedger || [], s.FirstDevice ? [s.FirstDevice] : []); });
            objs.forEach(function (o) {
                if (o && o.$id !== undefined) stops.push(padforge.model.on(o, "*", function (value, prop) {
                    // What is held moves the card's picture and nothing else
                    // of the card, many times a second.
                    if (prop === "StagePose") posePicture(o.PadIndex);
                    else schedule(prop in HOLDERS || prop === "PadIndex");
                }));
            });
        }
        schedule(false);
    }

    var queued = false, refollow = false;
    function schedule(again) {
        refollow = refollow || !!again;
        if (queued) return;
        queued = true;
        requestAnimationFrame(function () {
            queued = false;
            if (refollow) {
                refollow = false;
                var root = padforge.model.root();
                if (root) { follow(root); return; }
            }
            if (page.root && !page.root.hidden) refresh();
        });
    }

    if (window.padforge && padforge.model && padforge.model.onGraph) padforge.model.onGraph(function (root) {
        // A model lost with the connection is asked for once more.
        if (Object.keys(noModel).length) page.dirty = true;
        noModel = {};
        follow(root);
    });
    S.on("link", function () { schedule(false); });
    // The models wait for the colorways' list (pictureChoice). Its coming
    // changes no member the cards' view reads, so the cards are drawn again
    // as when a model would not draw (redraw).
    if (window.BoxModel3D && BoxModel3D.colorways) BoxModel3D.colorways().then(function () { redraw(); });

    S.page("home", {
        build: function (root) {
            page.root = root;
            if (sized) sized.observe(root, { box: "border-box" });
            refresh();
        },
        show: function () {
            page.whole = true;
            refresh();
        },
        // The pictures let their models go while another page shows.
        hide: function () {
            sweepPictures(true);
        }
    });
})();
