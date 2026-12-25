// The controller's page, #/pad/n: PadForge's pad page (Views/PadPage.xaml
// and PadPage.xaml.cs, bb59658c8) for the slot whose tag is Pad{n}. Its data
// is the slot's PadViewModel, the root's Pads entry whose PadIndex is n - 1
// (shell.js padOf), as MainWindow hands the page the open slot's view model
// (BindPadPage, MainWindow.xaml.cs 7001-7016). This file draws the header
// (PadPage.xaml 2275-2928): the type tile, the title, the Preset and the
// power button on the first line, the Driven by line under it, and the
// strip of the six sections. Under the strip is the section host, which
// each section fills from its own file, pages/pad-*.js, once it has
// registered with
//
//   padforge.pad.section(index, { mount(el, pad), unmount() })
//
// index is PadForge's section number (PadPage.xaml 2868-2927): 0 Mappings,
// 1 Sticks & Triggers, 2 Rumble & Haptics, 3 Motion & Touch, 4 Lights &
// Sound, 5 Macros & Menus. When a strip button is checked, the page calls
// unmount() on the section shown before, empties the host, and calls
// mount() with the empty host and the slot's PadViewModel, which is null
// until the box sends its graph. The page mounts the shown section again
// when the slot's PadViewModel becomes a different object, as when another
// controller's page opens or a new graph arrives, unmounts it while another
// page shows, and mounts it again on the way back. A section that has not
// registered shows its frame and its title. A section's button leaves the
// strip while the section has nothing for this controller.
//
// The section shown is the box's: the one that holds the slot's
// SelectedConfigTab (SelectedSection, PadViewModel.Sections.cs 131-133),
// which the section host of PadForge's page follows (PadPage.xaml 2944). A
// section's button sets that tab (GoToSection), and the page follows each
// tab the box sends. A tab set outside the page brings its group to the
// top. A box that does not send SelectedConfigTab and LastTabsOfSections
// leaves the section to the page, which then shows Mappings on its first
// tab when the shown section leaves the strip, through Mappings'
// toFirstTab(pad).
//
// Left out, since the box cannot see the PC's programs: SteamVR's state
// after a VR slot's name (2425-2439), which says whether SteamVR is
// installed on the PC.
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, Icons = global.BoxIcons;
    var h = S.h;
    var SVG_NS = "http://www.w3.org/2000/svg";
    var padforge = global.padforge = global.padforge || {};

    // PadForge's words (Resources/Strings/Strings.resx, line by key).
    var PW = BoxWords({
        Common_Cancel: "Cancel",                                // 63
        Common_Copy: "Copy",                                    // 71
        Common_Paste: "Paste",                                  // 72
        Common_Enabled: "Enabled",                              // 75
        Common_More: "More",                                    // 79
        Main_DeleteVC: "Delete virtual controller",             // 179
        Home_Card_Power: "Turn this controller on or off",      // 339
        Home_Device_NotConnected: "Not connected",              // 343
        Home_Device_Sending: "Sending input now",               // 350
        Pad_DrivenBy: "Driven by",                              // 388
        Pad_AddDevice: "Add Device",                            // 389
        Pad_Transport_Bluetooth: "Bluetooth",                   // 390
        Pad_Battery_Low: "Low",                                 // 394
        Pad_ClearMappings: "Clear Mappings",                    // 2088
        Pad_ClearMappingsConfirm: "Every mapping on this layer will be cleared. Source assignments, extra sources, and combine settings reset to defaults.", // 2089
        Pad_Preset: "Preset",                                   // 2236
        Pad_CopyTooltip: "Copy all mappings and settings to clipboard", // 2396
        Pad_PasteTooltip: "Paste mappings and settings from clipboard", // 2397
        Pad_CopyFrom: "Copy From" + String.fromCharCode(0x2026), // 2398
        Pad_CopyFromTooltip: "Copy settings from another configured device", // 2399
        Pad_ClearAll: "Clear All",                              // 2401
        Pad_Section_Sticks: "Sticks & Triggers",                // 5291
        Pad_Section_Rumble: "Rumble & Haptics",                 // 5292
        Pad_Section_Motion: "Motion & Touch",                   // 5293
        Pad_Section_Lights: "Lights & Sound",                   // 5294
        Pad_Section_Macros: "Macros & Menus",                   // 5295
        Pad_AssignOffer_Assign: "Assign",                       // 5545
        Pad_AssignOffer_Dismiss: "Not Now",                     // 5546
        ResetLabel_InputSurfaces: "Input Surfaces",             // 5797
        Pad_UnassignTooltip: "Unassign from this controller",   // 7265
        Pad_UnassignConfirmTitle: "Unassign Device",            // 7266
        Pad_UnassignConfirm_Format: "{0} will stop driving {1}, and its inputs will be taken out of this controller’s mappings.", // 7267
        Common_Unassign: "Unassign"                             // 7269
    });

    // The strip's sections in PadForge's order, each with its icon: a line
    // icon at 16 with a 1.8 stroke (SectionIcon, PadPage.xaml 376-387), or
    // the stick's filled shape at 16 (SectionIconShape, 388-396). The first
    // section's name is the slot's FirstSectionName (2878-2882,
    // PadViewModel.Sections.cs 446-452), and the others are PadForge's
    // words (2886-2927).
    var SECTIONS = [
        { name: null, line: "sectionButtons" },
        { name: PW.Pad_Section_Sticks, shape: "STICK" },
        { name: PW.Pad_Section_Rumble, line: "sectionRumble" },
        { name: PW.Pad_Section_Motion, line: "sectionMotion" },
        { name: PW.Pad_Section_Lights, line: "sectionLights" },
        { name: PW.Pad_Section_Macros, line: "sectionMacros" }
    ];

    // The registry

    var sections = {};
    var root = null;      // the page's element once built
    var host = null;      // the section host
    var picked = 0;       // the checked section
    var mounted = null;   // { index, section, pad } while one is mounted
    var visible = false;  // the page shows
    var shownSlot = null; // the slot it shows, by its PadIndex

    // The slot's PadViewModel, or null while the page does not show or the
    // box has not sent it.
    function padEntry() { return S.padOf(S.padIndex()); }

    // The slot's summary, which the header's power button and type tile
    // read (BindSlotState, PadPage.xaml.cs 156-164): the Dashboard's
    // SelectedSlotSummary, which is the summary in SlotSummaries whose
    // PadIndex is the open slot's (SyncSelectedSlotSummary,
    // DashboardViewModel.cs 161-173), named as the slot's page opens
    // (MainWindow.xaml.cs 6984). One box serves every page open on it and
    // names the slot of the page that told it last, so each page finds its
    // own slot's summary in the list by the same rule.
    function summaryOf(pad) {
        var r = S.root(), slots = r && r.Live && r.Live.Slots;
        if (!pad || !Array.isArray(slots)) return null;
        for (var i = 0; i < slots.length; i++) if (slots[i] && slots[i].PadIndex === pad.PadIndex) return slots[i];
        return null;
    }

    function unmountShown() {
        if (!mounted) return;
        var m = mounted;
        mounted = null;
        if (m.section && m.section.unmount) {
            try { m.section.unmount(); } catch (e) { if (global.console) console.error(e); }
        }
    }

    function mountPicked() {
        unmountShown();
        if (!host) return;
        host.textContent = "";
        var section = sections[picked];
        var pad = padEntry();
        mounted = { index: picked, section: section || null, pad: pad };
        // A section that scrolls inside itself, as Mappings does under its
        // card's head, gets a host that does not scroll.
        host.classList.toggle("self-scrolled", !!(section && section.scrolls));
        measureGutter();
        if (section && section.mount) {
            try { section.mount(host, pad); } catch (e) { if (global.console) console.error(e); }
        } else {
            // The frame and the title of a section no file fills yet.
            var frame = h("div", "pad-section-frame");
            frame.appendChild(h("h2", "pad-section-title", sectionName(picked, pad)));
            host.appendChild(frame);
        }
        UI.upgrade(host);
    }

    // PadForge's section pages are ScrollViewers with 36 at their sides
    // and the bar always shown (PadPage.xaml 4986), which WPF-UI lays over
    // the right padding (wpfui Controls/ScrollViewer/ScrollViewer.xaml
    // 38-54). The host keeps its bar's gutter at all times instead
    // (pad.css), and gives its width as --pad-gutter for a section to take
    // off its right margin.
    function measureGutter() {
        if (!host) return;
        var gutter = (host.offsetWidth - host.clientWidth) + "px";
        if (host.style.getPropertyValue("--pad-gutter") !== gutter) host.style.setProperty("--pad-gutter", gutter);
    }

    padforge.pad = {
        takeSectionFocus: takeSectionFocus,

        // Registers the section at index. A section that registers while
        // it shows is mounted at once.
        section: function (index, section) {
            sections[index] = section;
            if (visible && picked === index) mountPicked();
        },
        // The section that shows.
        get picked() { return picked; },
        // Whether the page follows the box's tab, and GoToTab's write for a
        // part's switch in a section (TabBtn_Click, PadPage.xaml.cs
        // 2326-2330), on a box the page follows.
        followsBox: function (pad) { return followsBox(pad); },
        goToTab: function (pad, tab) { if (followsBox(pad)) goToTab(pad, tab); },
        // What Search's landing takes from the page (shell/landing.js):
        // OpenSection, the group a tab shows, and TakeSectionFocus (the first
        // control of the section that shows).
        goToSection: function (pad, index) { if (followsBox(pad)) goToSection(pad, index); },
        groupOfTab: function (tab) { return groupOfTab(tab); },
        focusSection: function () { if (host) focusFirst(host); },
        // The tab the page wrote on the slot that the box has not answered
        // yet, or -1.
        sentTab: function (pad) { var w = pad ? writes.get(pad) : null; return w && w.count > 0 ? w.tab : -1; }
    };

    // The pickers' filter (PadViewModel.cs 1534-1834): what every picker of
    // inputs on the slot offers, in every section. The search is the
    // slot's MappingInputSearch, and narrows the pickers only while
    // Mappings is in its list, since its box is not on the page under the
    // picture (ApplyMappingPickerFilter, 1668-1693). The page holds that
    // view, and Mappings tells it here. The hidden devices are the ones not
    // shown among the slot's PickerDeviceFilterEntries, which has an entry for
    // each device whose inputs a picker lists (1779-1799).
    var listShown = {};

    function slotKey(pad) { return pad && pad.PadIndex != null ? pad.PadIndex : 0; }

    function entriesOf(pad) {
        return (pad && Array.isArray(pad.PickerDeviceFilterEntries) ? pad.PickerDeviceFilterEntries : []).filter(Boolean);
    }

    padforge.pad.pickerFilter = {
        // PickerFilterKey (1543-1544): a choice's device guid, or "any" for
        // the inputs of no one device.
        key: function (c) {
            var g = c && c.DeviceGuid;
            return typeof g === "string" && g ? g : "any";
        },
        // The slot's filter as its pickers apply it now: the search, the
        // hidden keys in lower case, and a key that changes with either.
        of: function (pad) {
            var hidden = {};
            entriesOf(pad).forEach(function (en) {
                if (en.IsShown === false && typeof en.Key === "string") hidden[en.Key.toLowerCase()] = true;
            });
            var search = listShown[slotKey(pad)] === true && pad && typeof pad.MappingInputSearch === "string"
                ? pad.MappingInputSearch : "";
            return { search: search, hidden: hidden, key: JSON.stringify([search, Object.keys(hidden).sort()]) };
        },
        // MatchesPickerFilter (1549-1559): a choice shows unless its device
        // is hidden or the search misses its name, in any case.
        matches: function (c, filter) {
            if (!c) return false;
            if (filter.hidden[padforge.pad.pickerFilter.key(c).toLowerCase()] === true) return false;
            if (filter.search && (typeof c.DisplayName !== "string"
                || c.DisplayName.toLowerCase().indexOf(filter.search.toLowerCase()) < 0)) return false;
            return true;
        },
        // Calls run each time the slot's filter has moved: another search, a
        // device hidden or shown, or entries made anew with other ones
        // hidden. Returns a function that stops the calls.
        follow: function (pad, run) {
            var m = padforge.model, own = [], filter = padforge.pad.pickerFilter;
            if (!m || !pad || pad.$id === undefined) return function () { };
            var key = filter.of(pad).key;
            function moved() {
                var now = filter.of(pad).key;
                if (now === key) return;
                key = now;
                run();
            }
            function stopOwn() {
                own.forEach(function (off) { off(); });
                own = [];
            }
            function hearEntries() {
                stopOwn();
                entriesOf(pad).forEach(function (en) {
                    if (en.$id !== undefined) own.push(m.on(en, "IsShown", moved));
                });
            }
            hearEntries();
            var offs = [m.on(pad, "MappingInputSearch", moved), m.on(pad, "PickerDeviceFilterEntries", function () {
                hearEntries();
                moved();
            })];
            return function () {
                stopOwn();
                offs.forEach(function (off) { off(); });
            };
        },
        // Mappings says whether it shows its list.
        setListShown: function (pad, shown) { listShown[slotKey(pad)] = !!shown; }
    };

    // The inputs no picker of the slot's inputs offers, in any section.
    // Left out, since the box has no cursor to read: Mouse Position X and
    // Y, which a mouse lists (MappingDisplayResolver.cs 2298-2301) and
    // which read the PC's cursor (IsMouseCursorSource, MappingItem.cs
    // 1596-1597). On the rows Mouse X and Mouse Y the touchpad's Pointer
    // entries are left out too: there PadForge puts the PC's cursor where the
    // finger is (KeyboardMouseVirtualController.cs, SetCursorPos), and the box
    // sends a mouse's movements alone. Every other row reads the finger's
    // place from them. A source that holds one keeps it, and its picker shows
    // no pick, as it does for an input the device filter hides.
    // target is the row's TargetSettingName, where the picker has a row.
    padforge.pad.leftOutInput = function (c, target) {
        if (!c || typeof c.Descriptor !== "string") return false;
        return c.Descriptor.indexOf("Mouse Position ") === 0
            || (target === "KbmMouseX" || target === "KbmMouseY") && /^Touchpad \d+ Pointer /.test(c.Descriptor);
    };

    // The slot's presets without those that the box's port can never hold
    // (PadViewModel.PresetsLeftOut, model/CableRoom.cs), as its receiver for
    // wireless Xbox 360 pads. A slot that is set to one, as by a PC's
    // settings, keeps it in its list. Made again when PadForge's list or the
    // pick changes, since fill() goes by the list itself.
    var presets = { from: null, out: null, id: null, list: null };
    function presetsOf(pad) {
        var from = pad.PresetChoices, out = pad.PresetsLeftOut, id = pad.ProfileId == null ? null : String(pad.ProfileId);
        if (!Array.isArray(from) || !Array.isArray(out) || !out.length) return from;
        if (presets.from !== from || presets.out !== out || presets.id !== id)
            presets = { from: from, out: out, id: id, list: from.filter(function (c) { return !c || c.Id === id || out.indexOf(c.Id) < 0; }) };
        return presets.list;
    }

    // The shown section is mounted again whenever the slot's PadViewModel
    // is a different object from the one it was given: when a graph
    // arrives, the first and each one after the socket reconnects or the
    // box restarts, when a new Pads list arrives, and when another slot's
    // page opens. Each graph drops the listeners of the one before
    // (data/model.js, receive), so the root's listener is added again with
    // each.
    function checkPad() {
        if (visible && mounted && padEntry() !== mounted.pad) mountPicked();
    }
    function onRoot() {
        watchPad();
        syncSections();
        checkPad();
        schedule();
    }
    if (padforge.model && padforge.model.onGraph) padforge.model.onGraph(function (state) {
        watched = null;
        // A new graph starts the count of unanswered writes again: a write
        // the box had not answered is answered in no change now, as on a
        // reconnect or after a change the box failed to send
        // (model/Channel.cs 25-27).
        writes = new WeakMap();
        if (state && state.$id !== undefined) padforge.model.on(state, "*", onRoot);
        onRoot();
    });

    // Which sections show (SyncSectionVisibility, PadPage.xaml.cs
    // 1583-1596): a section's button shows while one of its tabs has
    // something to show for this controller (FirstAvailableTab, 1575-1581).
    // Each section's tabs in page order (PadViewModel.Sections.cs 62-70):
    var SECTION_TABS = [[0, 2, 17], [3, 4, 14], [5, 9, 6, 11, 16], [8, 10, 13], [7, 12], [1, 15]];

    // SectionOfTab (PadViewModel.Sections.cs 79-85): the section that holds
    // a tab, or -1 for a number that names no tab.
    function sectionOf(tab) {
        for (var s = 0; s < SECTION_TABS.length; s++) if (SECTION_TABS[s].indexOf(tab) >= 0) return s;
        return -1;
    }

    // SelectedSection (PadViewModel.Sections.cs 131-133): the section that
    // shows for a tab, the first for a number that names no tab.
    function sectionShownFor(tab) { return Math.max(0, sectionOf(tab)); }

    // VirtualControllerType by value, for a box that sends the number.
    var TYPES = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];

    function typeName(pad) {
        return pad ? (typeof pad.OutputType === "number" ? TYPES[pad.OutputType] : pad.OutputType) : null;
    }

    // Whether a tab has something to show (IsTabAvailable, 1562-1570).
    // Output and Bass Shakers follow their slot-type gates. The picture,
    // Mappings, Macros and Menus are no group and always show. Every other
    // tab is a group that SyncTabVisibility shows or collapses on the
    // slot's type and on what it works out about the device picked in
    // Driven by (969-1361), which the box works out as PadForge does and
    // sends whole as the entry's SelectedDeviceCaps, each fact under its
    // local's name. A pad without a picked device has no facts, and a fact
    // left out keeps its group up: only a fact that is there collapses a
    // group.
    function tabShows(pad, tab) {
        var caps = pad.SelectedDeviceCaps;
        function known(v) { return typeof v === "boolean" ? v : null; }
        function fact(name) { return known(caps && typeof caps === "object" ? caps[name] : undefined); }
        // Any of several facts: true when the box sent one true, false
        // when it sent each false, else not known.
        function anyOf() {
            var result = false;
            for (var i = 0; i < arguments.length; i++) {
                var v = fact(arguments[i]);
                if (v === true) return true;
                if (v === null) result = null;
            }
            return result;
        }
        var type = typeName(pad);
        var isKbm = type === "KeyboardMouse", isMidi = type === "Midi", isVr = type === "Vr";
        // A raw slot whose profile declares no analog triggers (985-988),
        // with no ExtendedConfig counted as none, as PadForge counts a null.
        var ext = pad.ExtendedConfig;
        var count = ext === null ? 0
            : ext && typeof ext === "object" && typeof ext.TriggerCount === "number" ? ext.TriggerCount : null;
        var rawNoTriggers = (type === "Extended" || type === "Nintendo") && count === 0;
        // A row that only takes output has no stick or trigger (1252-1256).
        var outputOnly = fact("outputOnlyRow") === true;
        switch (tab) {
            case 17: return known(pad.OutputTabVisible) !== false;                         // 1565
            case 16: return known(pad.RumbleAudioTabVisible) !== false;                    // 1566
            case 3: return !(isMidi || isVr) && !outputOnly;                               // 980
            case 4: return !(isMidi || isKbm || isVr || rawNoTriggers) && !outputOnly;     // 989-990
            case 5: return fact("hasForceFeedback") !== false;                             // 1242
            case 6: return fact("hasAdaptiveTriggers") !== false;                          // 1266-1267
            case 7: return anyOf("hasLightbar", "hasGuideLed", "hasPeripheralLighting") !== false; // 1289-1291
            case 8: return fact("hasGyro") !== false;                                      // 1348-1349
            case 9: return fact("hasImpulseTriggers") !== false;                           // 1350-1351
            case 10: return fact("hasTouchpad") !== false;                                 // 1352-1353
            case 12: return fact("hasAudio") !== false;                                    // 1354-1355
            case 13: return fact("hasIrPointer") !== false;                                // 1356-1357
            case 14: return fact("hasMouse") !== false;                                    // 1358-1359
            case 11: return anyOf("hasWheel", "hasGenericWheel") !== false;                // 1360-1361
            default: return sectionOf(tab) >= 0;                                           // 1567-1569
        }
    }

    // FirstAvailableTab (1575-1581): a section's first tab that has
    // something to show, in page order, or -1.
    function firstShownTab(pad, section) {
        var tabs = SECTION_TABS[section] || [];
        for (var i = 0; i < tabs.length; i++) if (tabShows(pad, tabs[i])) return tabs[i];
        return -1;
    }

    // What the page listens on: the slot's PadViewModel and the records
    // under it whose members the strip and the header read, the slot's
    // summary, the list of summaries, the devices under Driven by and the
    // Keyboard + Mouse settings. A graph drops every listener, and each of
    // these can be replaced.
    var STRIP_MEMBERS = { SelectedDeviceCaps: 1, OutputType: 1, ExtendedConfig: 1, OutputTabVisible: 1, RumbleAudioTabVisible: 1 };
    var watched = null;

    // The page's writes of each slot's tab that the box has not answered,
    // by the slot's PadViewModel: how many, and the last one's tab. The box
    // applies each message from the page and then sends what changed, with
    // a written member sent back whether it changed or not
    // (model/Channel.cs, Receive and Set), so each write gets one tab
    // back, in order. A tab that comes while a later write is unanswered is
    // older than that write, and the page waits for the box's answer to
    // it. The members the box's setter raises after the tab come after it,
    // so until the last answer the page's copies of those, such as
    // IsButtonsListView, are older than the write too (padforge.pad.sentTab).
    // A tab that comes with no write unanswered was set outside the page.
    // The count goes with the object: a slot's PadViewModel the box sends
    // again in full is a new object here (data/model.js 91-96), and starts
    // with none.
    var writes = new WeakMap();

    function devicesOf(pad) { return pad && Array.isArray(pad.MappedDevices) ? pad.MappedDevices : []; }

    function sameList(a, b) {
        if (a.length !== b.length) return false;
        for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
        return true;
    }

    function watchPad() {
        var r = S.root();
        var pad = padEntry();
        var now = {
            pad: pad,
            caps: pad && pad.SelectedDeviceCaps,
            ext: pad && pad.ExtendedConfig,
            kbm: pad && pad.KbmConfig,
            layout: pad && pad.Xbox360LayoutBar,
            live: r && r.Live,
            engine: r && r.Live && r.Live.Engine,
            summary: summaryOf(pad),
            devices: devicesOf(pad).slice()
        };
        if (watched && watched.pad === now.pad && watched.caps === now.caps && watched.ext === now.ext
            && watched.kbm === now.kbm && watched.layout === now.layout && watched.live === now.live && watched.engine === now.engine
            && watched.summary === now.summary && sameList(watched.devices, now.devices)) return;
        if (watched) watched.offs.forEach(function (off) { off(); });
        // The box's answers to the writes on a slot no longer shown are
        // not heard, so they are not waited for when it shows again.
        if (watched && watched.pad && watched.pad !== now.pad) writes.delete(watched.pad);
        watched = now;
        watched.offs = [];
        var model = padforge.model;
        function listen(obj, prop, fn) {
            if (obj && typeof obj === "object" && obj.$id !== undefined) watched.offs.push(model.on(obj, prop, fn));
        }
        listen(pad, "*", function (value, prop) {
            // The box answers each pick, and a pick it refuses comes back as
            // the value the picker was last filled with. So a picker is
            // filled again at each answer.
            if (prop === "ProfileId" && els.hm) els.hm.value = undefined;
            else if (prop === "KbmSurfaces" && els.kbm) els.kbm.value = undefined;
            if (STRIP_MEMBERS[prop]) syncSections();
            // A tab from the box. The answer to the page's oldest
            // unanswered write waits while a later write is unanswered, and
            // the answer to the last one is followed. A tab with no write
            // unanswered was set outside the page, by the box itself
            // (PadViewModel.cs 319-320, 5644, 7379, 7387, 7644-7645,
            // 9011-9012) or by another page open on the box. The page
            // follows it and brings its group to the top, as PadForge's
            // page does for a tab it did not select (PadPage.xaml.cs
            // 4437-4448), with no fallback for a tab it hides. A change of
            // what shows that came while a write was unanswered is checked
            // once the last answer is in, as PadForge's SyncTabVisibility
            // ran after the tab was set.
            else if (prop === "SelectedConfigTab" && pad === padEntry() && followsBox(pad)) {
                var w = writes.get(pad), answer = !!w && w.count > 0;
                if (answer) w.count--;
                if (!answer) followBox(pad, true);
                else if (w.count === 0 && w.recheck) syncSections();
                else if (w.count === 0) followBox(pad, false);
            }
            changed();
        });
        listen(now.caps, "*", syncSections);
        listen(now.ext, "TriggerCount", syncSections);
        listen(now.kbm, "*", changed);
        listen(now.layout, "*", function (value, prop) {
            if (prop === "Layout" && els.layout) els.layout.value = undefined;
            changed();
        });
        listen(now.live, "*", changed);
        listen(now.engine, "SlotSummaries", changed);
        listen(now.summary, "*", changed);
        now.devices.forEach(function (d) { listen(d, "*", changed); });
    }

    function changed() {
        watchPad();
        schedule();
    }

    function syncSections() {
        if (!els.buttons) return;
        var pad = padEntry();
        els.buttons.forEach(function (b, index) {
            b.hidden = !!pad && !SECTION_TABS[index].some(function (tab) { return tabShows(pad, tab); });
        });
        // On a box the page follows, the tab gives way here if it has
        // nothing to show, and the page shows its section. While the page's
        // own write is unanswered, the check waits for the answer.
        if (pad && followsBox(pad)) {
            var w = writes.get(pad);
            if (w && w.count > 0) {
                w.recheck = true;
            } else {
                if (w) w.recheck = false;
                if (!ensureTabShown(pad)) followBox(pad, false);
            }
            return;
        }
        // A section that leaves the strip while it is picked gives way to
        // the controller's picture (EnsureSelectedTabAvailable, 1601-1608).
        if (els.buttons[picked].hidden) {
            if (sections[0] && sections[0].toFirstTab) sections[0].toFirstTab(pad);
            choose(0);
        }
    }

    // The header

    var els = {};
    var K = null;         // the pad kit (pages/pad-kit.js), which loads after this file
    var moreMenu = null;  // the header More's menu while it is open
    var drawn = { pad: undefined };   // what the header shows of which slot
    var frame = 0;

    function sectionName(index, pad) {
        return index === 0 ? (pad && typeof pad.FirstSectionName === "string" ? pad.FirstSectionName : "") : SECTIONS[index].name;
    }

    // The header draws once in the next animation frame however often it
    // is asked before then: a device's light changes as fast as its input.
    function schedule() {
        if (frame || !root) return;
        frame = global.requestAnimationFrame(function () {
            frame = 0;
            render();
        });
    }

    // A write of the page's to the box. The box sends the member back after
    // each write, so a value it refuses or changes comes back as it holds it
    // (model/Channel.cs, Set, the forced resend).
    function write(obj, prop, value) {
        var m = padforge.model;
        if (m && obj && obj.$id !== undefined) m.set(obj, prop, value);
    }

    function build(page) {
        root = page;
        page.classList.add("pad-page");
        var head = h("div", "pad-head");

        // Line 1 (PadPage.xaml 2276-2588): the type tile and the title, the
        // Preset, then the power button and More.
        var line = h("div", "pad-line");
        var id = h("div", "pad-id");
        var dock = h("div", "pad-dock");
        els.tile = h("div", "pad-type-tile");
        dock.appendChild(els.tile);
        // The title (2354-2357): OutputTypeDisplayName, then the slot's
        // TypeInstanceLabel after " #" at 15 in the body face.
        els.title = h("h1", "pad-title");
        els.typeName = h("span", "pad-type-name");
        els.title.appendChild(els.typeName);
        els.instance = h("span", "pad-instance");
        els.title.appendChild(els.instance);
        dock.appendChild(els.title);
        id.appendChild(dock);

        // The Preset (2360-2424): its label, then one of two pickers and its
        // reset 14 after it. A slot with an HIDMaestro profile picks its
        // PresetChoices by Id into ProfileId. A Keyboard + Mouse slot picks
        // its KbmConfig.AvailableKbmSurfaces by Value into KbmSurfaces, and
        // the label then says Input Surfaces. The bar shows for either
        // (SyncExtendedConfigBar, PadPage.xaml.cs 4658-4662).
        els.preset = h("div", "pad-preset");
        els.presetLabel = h("span", "pad-preset-label", PW.Pad_Preset);
        els.preset.appendChild(els.presetLabel);
        els.hm = picker(PW.Pad_Preset, function (v) { write(drawn.pad, "ProfileId", v); }, false);
        els.kbm = picker(PW.ResetLabel_InputSurfaces, function (v) { write(drawn.pad, "KbmSurfaces", v); }, true);
        els.preset.appendChild(els.hm.part);
        els.preset.appendChild(els.kbm.part);
        // The box's Xbox 360 layout pick (model/Xbox360Layout.cs), which
        // PadForge does not have: each pad's game controller interface alone
        // or a retail pad's four, beside the HIDMaestro profile while the
        // slot's profile presents HIDMaestro's wired XUSB function. Its
        // label and choices are the box's words, sent in the pad's
        // Xbox360LayoutBar.
        els.layoutLabel = h("span", "pad-preset-label pad-layout-label");
        els.layout = picker("", function (v) {
            var bar = drawn.pad && drawn.pad.Xbox360LayoutBar;
            if (bar) write(bar, "Layout", v);
        }, false);
        // It has no reset of its own, so the reset's place goes.
        els.layout.part.removeChild(els.layout.reset);
        els.preset.appendChild(els.layoutLabel);
        els.preset.appendChild(els.layout.part);
        id.appendChild(els.preset);
        line.appendChild(id);

        // The power button (2441-2544): a StateToggleButton in the StatePill
        // look, 38 tall, inside its Halo.
        els.halo = h("span", "pad-power-halo");
        els.power = h("button", "state-pill pad-power");
        els.power.type = "button";
        els.power.setAttribute("aria-label", PW.Common_Enabled);
        els.flame = h("span", "pad-power-flame");
        els.power.appendChild(els.flame);
        // SlotStateWord (2539) is read out as it changes.
        els.word = h("span", "pad-power-word");
        els.word.setAttribute("aria-live", "polite");
        els.power.appendChild(els.word);
        // SlotPower_Click (PadPage.xaml.cs 2593-2601): the box turns the
        // slot to the opposite of SettingsManager.SlotEnabled, the ground
        // truth, and runs MainWindow's handler (MainWindow.xaml.cs
        // 2489-2493).
        els.power.addEventListener("click", function () {
            var pad = drawn.pad;
            if (pad) S.invoke(S.root(), "SlotEnabledToggled", { PadIndex: pad.PadIndex });
        });
        els.halo.appendChild(els.power);
        line.appendChild(els.halo);

        // More (2546-2587): what acts on the whole controller, a Button 40
        // by 38 and 14 after the power button, tipped More. Its dots are
        // three of 3.2 across, 6.5 apart, in the secondary text (2567-2569).
        // Its name, "More, Xbox #1", is set as the title is (2559-2565).
        els.more = h("button", "ui-button pad-more");
        els.more.type = "button";
        els.more.title = PW.Common_More;
        els.more.setAttribute("aria-haspopup", "menu");
        els.more.setAttribute("aria-expanded", "false");
        var dots = document.createElementNS(SVG_NS, "svg");
        dots.setAttribute("class", "pad-more-dots");
        dots.setAttribute("viewBox", "0 0 16.2 3.2");
        dots.setAttribute("aria-hidden", "true");
        dots.setAttribute("focusable", "false");
        var dotsPath = document.createElementNS(SVG_NS, "path");
        dotsPath.setAttribute("d", "M0,1.6 a1.6,1.6 0 1 0 3.2,0 a1.6,1.6 0 1 0 -3.2,0 M6.5,1.6 a1.6,1.6 0 1 0 3.2,0 a1.6,1.6 0 1 0 -3.2,0"
            + " M13,1.6 a1.6,1.6 0 1 0 3.2,0 a1.6,1.6 0 1 0 -3.2,0");
        dots.appendChild(dotsPath);
        els.more.appendChild(dots);
        els.more.addEventListener("click", openMore);
        line.appendChild(els.more);
        head.appendChild(line);

        // Line 2 (PadPage.xaml 2590-2824): the devices that drive the
        // controller, and Add Device.
        var devices = h("div", "pad-devices");
        var label = h("div", "pad-driven-label", PW.Pad_DrivenBy);
        label.id = "pad-driven-label";
        devices.appendChild(label);
        els.flow = h("div", "pad-device-flow");
        els.list = h("div", "pad-device-list");
        els.list.setAttribute("role", "listbox");
        els.list.setAttribute("aria-labelledby", label.id);
        UI.listKeys(els.list, {
            whole: true,
            rows: function () { return drawn.pills.map(function (p) { return p.el; }); },
            words: function (i) { return drawn.pills[i].d.Name; },
            go: function (i, e) { toPill(i, e.ctrlKey); }
        });
        els.list.addEventListener("keydown", listKey);
        els.flow.appendChild(els.list);
        // Add Device (2806-2823): a QuietButton 34 tall at the least, its
        // plus at 14, that opens the Devices page, where a device is given
        // to this controller (AddDevice_Click, PadPage.xaml.cs 2603-2605,
        // MainWindow.xaml.cs 2494).
        var add = h("button", "ui-button quiet pad-add-device");
        add.type = "button";
        var plus = Icons.line("plus", 14, 2);
        plus.classList.add("pad-add-plus");
        add.appendChild(plus);
        add.appendChild(document.createTextNode(PW.Pad_AddDevice));
        add.addEventListener("click", function () { S.go("#/devices"); });
        els.flow.appendChild(add);
        devices.appendChild(els.flow);
        head.appendChild(devices);

        // The assignment offer (2826-2866): a band in the wait colors 12
        // under Driven by, shown while HasAssignOffer, when a device connected
        // while this page was open and a setting under Assignment Prompts
        // applies (InputService.cs 5910-5989). The box writes the sentence
        // (AssignOfferText, PadViewModel.cs 1424-1428). Its door is E8DE,
        // which cannot ship, so DoorArrowLeft24 stands in (2849-2851). Assign
        // gives the device to this controller as a drop does
        // (MainWindow.xaml.cs 1038-1042). Not Now stops this device's offer
        // to this controller for the session (InputService.cs 5991).
        els.offer = h("div", "pad-offer");
        els.offer.hidden = true;
        var door = UI.symbol("DoorArrowLeft24", 16);
        door.classList.add("pad-offer-door");
        els.offer.appendChild(door);
        els.offerText = h("div", "pad-offer-line");
        els.offer.appendChild(els.offerText);
        els.offerAssign = h("button", "ui-button ember-primary pad-offer-assign", PW.Pad_AssignOffer_Assign);
        els.offerAssign.type = "button";
        els.offerAssign.addEventListener("click", function () { S.invoke(drawn.pad, "AcceptAssignOfferCommand"); });
        els.offer.appendChild(els.offerAssign);
        els.offerDismiss = h("button", "ui-button quiet pad-offer-dismiss", PW.Pad_AssignOffer_Dismiss);
        els.offerDismiss.type = "button";
        els.offerDismiss.addEventListener("click", function () { S.invoke(drawn.pad, "DismissAssignOfferCommand"); });
        els.offer.appendChild(els.offerDismiss);
        head.appendChild(els.offer);

        // The box's own line while its one USB cable has no room for this
        // controller beside the others, with the change of preset that would
        // let it on (CableNote, model/CableRoom.cs). PadForge gives each
        // controller a port of its own and has no such line. The box sends the
        // words, and none while the controller fits. It is the kit's InfoBar
        // with the warning's look, as the line over the macros' editor is
        // (pad-macros.js, keysHeldNote).
        els.cable = h("div", "ui-infobar warning pad-cable-note");
        els.cable.setAttribute("data-ui", "InfoBar");
        els.cable.setAttribute("role", "status");
        els.cableText = h("div", "ui-infobar-text");
        els.cable.appendChild(els.cableText);
        els.cable.hidden = true;
        head.appendChild(els.cable);

        // The sections (PadPage.xaml 2868-2927).
        var band = h("div", "section-band");
        els.strip = h("div", "section-strip");
        els.strip.setAttribute("role", "radiogroup");
        els.buttons = SECTIONS.map(function (s, index) {
            var b = h("button", "section-strip-button");
            b.type = "button";
            b.setAttribute("role", "radio");
            b.setAttribute("aria-checked", index === picked ? "true" : "false");
            var icon = s.shape
                ? Icons.shape(Icons[s.shape], 16, { cls: "section-icon" })
                : UI.strokeIcon(Icons.LINES[s.line], 16, 1.8);
            icon.classList.add("section-icon");
            b.appendChild(icon);
            b.appendChild(h("span", "section-name", s.name || ""));
            b.appendChild(h("span", "section-underline"));
            b.addEventListener("click", function () { pick(index); });
            els.strip.appendChild(b);
            return b;
        });
        band.appendChild(els.strip);
        head.appendChild(band);
        page.appendChild(head);

        host = h("div", "pad-section-host");
        host.id = "pad-section-host";
        page.appendChild(host);
        new ResizeObserver(measureGutter).observe(host);
    }

    // A picker of the Preset's (2381-2424): the shared ComboBox, 380 at
    // most, and its SettingResetButton, which is made for each slot. While
    // the list is closed, the Preset's picker takes no arrow, Page, Home or
    // End key (ProfileCombo_PreviewKeyDown, PadPage.xaml.cs 5662-5672), and
    // the Input Surfaces picker no letter, digit or Alt with an arrow either
    // (MappingComboBox_PreviewKeyDown and KeyStaysOutOfMappings, 5722-5747).
    function picker(label, onPick, mappingKeys) {
        var p = { part: h("span", "pad-preset-picker"), list: undefined, value: undefined };
        p.select = h("select", "pad-preset-combo");
        p.select.setAttribute("data-ui", "ComboBox");
        p.select.setAttribute("data-closed-keys", mappingKeys ? "mappings" : "ignore");
        p.select.setAttribute("aria-label", label);
        p.select.addEventListener("change", function () { onPick(p.select.value); });
        p.part.appendChild(p.select);
        p.reset = h("span", "pad-preset-reset");
        p.part.appendChild(p.reset);
        return p;
    }

    // A click on a section's button runs GoToSection, also on the section
    // already shown (SectionBtn_Click, PadPage.xaml.cs 2334-2338). A box the
    // page does not follow leaves the click to the page: a click on the
    // section shown changes nothing, and its content keeps its scroll.
    function pick(index) {
        var pad = padEntry();
        if (pad && followsBox(pad)) {
            goToSection(pad, index);
            return;
        }
        if (index === picked && mounted) return;
        choose(index);
    }

    // Whether the page follows the box's tab: the box sends the slot's
    // SelectedConfigTab and, for GoToSection, the tab each section was
    // last on (LastTabOfSection, PadViewModel.Sections.cs 242-243), in
    // section order as LastTabsOfSections.
    function followsBox(pad) {
        var last = pad && pad.LastTabsOfSections;
        return !!pad && typeof pad.SelectedConfigTab === "number" && Array.isArray(last)
            && last.length === SECTION_TABS.length;
    }

    // GoToTab's write (PadPage.xaml.cs 2441-2448): the slot's tab is set,
    // and the strip and the host show its section at once
    // (SyncSectionSelection, 2463-2484) while the box's answer comes.
    function goToTab(pad, tab) {
        var w = writes.get(pad) || { count: 0, tab: -1, recheck: false };
        w.count++;
        w.tab = tab;
        writes.set(pad, w);
        write(pad, "SelectedConfigTab", tab);
        var s = sectionShownFor(tab);
        if (s !== picked) choose(s);
    }

    // GoToSection (2425-2433): a section opens on the tab it was last on. A
    // tab that is not the section's, or that this page does not show for
    // the controller (IsTabAvailable, 1562-1570), gives way to the
    // section's first tab that shows.
    function goToSection(pad, index) {
        var tab = pad.LastTabsOfSections[index];
        if (sectionOf(tab) !== index || !tabShows(pad, tab)) tab = firstShownTab(pad, index);
        if (tab >= 0) goToTab(pad, tab);
    }

    // The page in step with the box's tab: the tab's section shows
    // (SelectedSection, PadViewModel.Sections.cs 131-133), and a tab set
    // outside the page (jump) brings its group to the top (4446-4448). The
    // box sends the tab ahead of SelectedSection in the same batch
    // (model/Channel.cs, Set and MarkDirty), so the page works the section
    // out from the tab.
    function followBox(pad, jump) {
        var tab = pad.SelectedConfigTab;
        var s = sectionShownFor(tab);
        if (s !== picked) choose(s);
        if (jump) scrollGroupToTop(tab);
    }

    // EnsureSelectedTabAvailable (1601-1608), run where PadForge runs it: at
    // the end of SyncTabVisibility (1494) and on a change of
    // RumbleAudioTabVisible or OutputTabVisible (4513), which reach the page
    // through syncSections. A tab with nothing to show here gives way to
    // the first tab of its section that has, so the user stays in the
    // section, else to the picture. The box draws no tabs
    // (model/shims/Boundary.cs, PadPage), so the page does this for it.
    // Returns whether it moved the tab.
    function ensureTabShown(pad) {
        var tab = pad.SelectedConfigTab;
        if (tabShows(pad, tab)) return false;
        var fallback = firstShownTab(pad, sectionOf(tab));
        goToTab(pad, fallback >= 0 ? fallback : 0);
        return true;
    }

    // TabOfGroupName (PadPage.xaml.cs 1497-1515): each group of a stacked
    // section by its x:Name, with the tab that shows it. A section marks
    // each group it draws with its x:Name (pad-kit.js bareGroup).
    var TAB_OF_GROUP_NAME = {
        TabSticks: 3, TabTriggers: 4, TabForceFeedback: 5, TabAdaptiveTriggers: 6, TabLighting: 7, TabGyro: 8,
        TabImpulseTriggers: 9, TabTouchpad: 10, TabWheel: 11, TabAudio: 12, TabPointer: 13, TabMouse: 14,
        TabBassShakers: 16
    };

    // GroupOfTab (1517-1526): the group that holds a tab's content in the
    // section shown, null for the tabs that are parts of Buttons and of
    // Macros and Menus, and for a group the section does not draw.
    function groupOfTab(tab) {
        for (var name in TAB_OF_GROUP_NAME) {
            if (TAB_OF_GROUP_NAME[name] === tab) return host ? host.querySelector('[data-name="' + name + '"]') : null;
        }
        return null;
    }

    // ScrollGroupToTop (2486-2501): brings a group's heading to the top of
    // its section's column once the layout has settled. A section can draw
    // again in the next animation frame, and its parts that size by
    // ResizeObserver settle only after that frame's layout, which comes
    // after the frame's animation callbacks, so the page measures in the
    // frame after the next. The offset is the group's top in the panel
    // that holds the section's groups, the ScrollViewer's content
    // (2497-2499): the StackPanel that pages/pad-sticks.js draws as the
    // section's root, and the TileGridPanel the other sections draw as
    // their tiles. The panel's margin stays over the group, as in PadForge.
    // Only the last tab asked for before the measure is brought up.
    var scrollAsk = { tab: -1, frame: 0 };
    function scrollGroupToTop(tab) {
        scrollAsk.tab = tab;
        if (scrollAsk.frame) return;
        scrollAsk.frame = global.requestAnimationFrame(function () {
            scrollAsk.frame = global.requestAnimationFrame(function () {
                scrollAsk.frame = 0;
                var group = groupOfTab(scrollAsk.tab), column = group && group.parentElement;
                if (!column || !group.getClientRects().length || !host.contains(column)) return;
                var edge = column.getBoundingClientRect().top + column.clientTop
                    + parseFloat(global.getComputedStyle(column).paddingTop);
                var down = Math.max(0, group.getBoundingClientRect().top - edge);
                if (pageScrolls()) root.scrollTop = sectionTop() + down;
                else host.scrollTop = down;
            });
        });
    }

    // On a narrow page the page scrolls as a whole, its head too (pad.css).
    // A section's top is then where the head has gone up and the sections'
    // line stands over it.
    function pageScrolls() { return !!host && global.getComputedStyle(host).overflowY === "visible"; }
    function sectionTop() {
        var at = host.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;
        return Math.max(0, at - els.strip.parentNode.offsetHeight);
    }

    // Checks a section's button, and shows the section while the page
    // shows.
    function choose(index) {
        // A key on a control of the old section opened this one, as a sound
        // row's Open Macro does. That control leaves the page with its
        // section, so the focus goes into the new one (PadPage.xaml.cs,
        // OnPadVmPropertyChanged on SelectedSection).
        var follows = index !== picked && visible && S.keyboardLast() && host.contains(document.activeElement);
        picked = index;
        els.buttons.forEach(function (b, i) { b.setAttribute("aria-checked", i === index ? "true" : "false"); });
        var down = root.scrollTop;
        if (visible) mountPicked();
        if (follows) takeSectionFocus();
        showPicked();
        // Another section starts at its top, with the head where it was.
        if (pageScrolls()) root.scrollTop = Math.min(down, sectionTop());
    }

    // TakeSectionFocus (PadPage.xaml.cs): puts the focus on the shown
    // section's first control once it is laid out, unless it is in the
    // section already. A section can draw again in the next animation frame,
    // so the page looks in the frame after. A section asked for before the
    // page shows takes the focus as the page does (focusFirst).
    var sectionFocus = { owed: false, frame: 0 };
    function takeSectionFocus() {
        sectionFocus.owed = true;
        if (sectionFocus.frame) return;
        sectionFocus.frame = global.requestAnimationFrame(function () {
            sectionFocus.frame = global.requestAnimationFrame(function () {
                sectionFocus.frame = 0;
                if (!visible || !host) return;
                sectionFocus.owed = false;
                if (host.contains(document.activeElement)) return;
                var first = UI.tabStops(host)[0];
                if (first) first.focus();
            });
        });
    }

    // The strip scrolls sideways on a narrow page (pad.css), so the picked
    // section's button comes into it whole, with some of the next one.
    function showPicked() {
        var strip = els && els.strip, b = strip && els.buttons[picked];
        if (!b || strip.scrollWidth <= strip.clientWidth) return;
        var s = strip.getBoundingClientRect(), r = b.getBoundingClientRect(), room = 40;
        if (r.left - room < s.left) strip.scrollLeft += r.left - room - s.left;
        else if (r.right + room > s.right) strip.scrollLeft += r.right + room - s.right;
    }

    // A new slot in the header: what was drawn for the last one goes, and
    // the resets are made for this one's PadViewModel.
    function newPad(pad) {
        if (drawn.src) drawn.src.close();
        closeMore();
        drawn = { pad: pad, type: undefined, pills: [], src: null };
        els.hm.list = els.kbm.list = undefined;
        els.hm.value = els.kbm.value = undefined;
        els.list.textContent = "";
        els.hm.reset.textContent = "";
        els.kbm.reset.textContent = "";
        K = K || global.BoxPadKit;
        if (!pad || !K) return;
        drawn.src = new K.Source();
        els.hm.reset.appendChild(K.settingReset(drawn.src, pad, "ResetSettingCommand", PW.Pad_Preset, "ProfileId"));
        els.kbm.reset.appendChild(K.settingReset(drawn.src, pad, "ResetSettingCommand", PW.ResetLabel_InputSurfaces, "KbmSurfaces"));
        UI.upgrade(els.preset);
    }

    function render() {
        if (!root || !visible) return;
        var pad = padEntry();
        if (pad !== drawn.pad) newPad(pad);
        var sum = summaryOf(pad);
        var heat = sum ? sum.Heat : null;

        // The type tile (2300-2343): the slot's type at 27 in a tile 46
        // square, ember while the slot forges or waits, in its Halo's light
        // while it forges, by the summary's Heat.
        var type = pad ? S.typeOf(typeName(pad)) : null;
        if (type !== drawn.type) {
            drawn.type = type;
            els.tile.textContent = "";
            if (type) els.tile.appendChild(Icons.type(type, 27));
        }
        els.tile.classList.toggle("warm", heat === "Forging" || heat === "Waiting");
        els.tile.classList.toggle("lit", heat === "Forging");

        els.typeName.textContent = pad && typeof pad.OutputTypeDisplayName === "string" ? pad.OutputTypeDisplayName : "";
        els.instance.textContent = pad && pad.TypeInstanceLabel != null ? " #" + pad.TypeInstanceLabel : "";
        // "{0}, {1} #{2}" of Common_More, OutputTypeDisplayName and
        // TypeInstanceLabel (2559-2565).
        els.more.setAttribute("aria-label", PW.Common_More + ", " + (pad && typeof pad.OutputTypeDisplayName === "string" ? pad.OutputTypeDisplayName : "")
            + " #" + (pad && pad.TypeInstanceLabel != null ? pad.TypeInstanceLabel : ""));
        els.buttons[0].querySelector(".section-name").textContent = sectionName(0, pad);

        renderPreset(pad);
        renderPower(sum);
        renderDevices(pad);
        renderOffer(pad);
        // A screen reader reads the line out each time its text is set.
        var cable = pad && typeof pad.CableNote === "string" ? pad.CableNote : "";
        if (els.cableText.textContent !== cable) els.cableText.textContent = cable;
        els.cable.hidden = !cable;
    }

    // Each button is enabled while the box offers its command.
    function renderOffer(pad) {
        var on = !!pad && pad.HasAssignOffer === true;
        els.offer.hidden = !on;
        if (!on) return;
        els.offerText.textContent = typeof pad.AssignOfferText === "string" ? pad.AssignOfferText : "";
        els.offerAssign.disabled = !offers(pad, "AcceptAssignOfferCommand");
        els.offerDismiss.disabled = !offers(pad, "DismissAssignOfferCommand");
    }

    function renderPreset(pad) {
        var isKbm = typeName(pad) === "KeyboardMouse";
        var bar = !!pad && (pad.HasHMaestroProfileBar === true || isKbm);
        els.preset.hidden = !bar;
        els.hm.part.hidden = isKbm;
        els.kbm.part.hidden = !isKbm;
        els.presetLabel.textContent = isKbm ? PW.ResetLabel_InputSurfaces : PW.Pad_Preset;
        if (!bar) return;
        if (isKbm) fill(els.kbm, pad.KbmConfig && pad.KbmConfig.AvailableKbmSurfaces, "Value", pad.KbmSurfaces);
        else fill(els.hm, presetsOf(pad), "Id", pad.ProfileId);
        var layout = !isKbm ? pad.Xbox360LayoutBar : null;
        var shown = !!layout && layout.Shown === true;
        els.layoutLabel.hidden = !shown;
        els.layout.part.hidden = !shown;
        if (!shown) return;
        var label = typeof layout.Label === "string" ? layout.Label : "";
        els.layoutLabel.textContent = label;
        els.layout.select.setAttribute("aria-label", label);
        fill(els.layout, layout.Choices, "Id", layout.Layout);
    }

    // Lists a picker's choices by their Name and picks the one whose key is
    // value, or none.
    function fill(p, list, key, value) {
        list = Array.isArray(list) ? list : [];
        var want = value == null ? null : String(value);
        if (list === p.list && want === p.value) return;
        if (list !== p.list) {
            p.list = list;
            p.select.textContent = "";
            list.forEach(function (c) {
                var o = h("option", null, c && typeof c.Name === "string" ? c.Name : "");
                o.value = c && c[key] != null ? String(c[key]) : "";
                p.select.appendChild(o);
            });
        }
        p.value = want;
        var at = -1;
        for (var i = 0; i < p.select.options.length; i++) if (p.select.options[i].value === want) { at = i; break; }
        p.select.selectedIndex = at;
        UI.refresh(p.select);
    }

    // The power button (2441-2544), on the slot's summary: on while the
    // summary's IsEnabled, the flame and the StateWord in the summary's
    // Heat, its two-line tooltip the StateWord and what a click does, the
    // StateWord as its help text, and the flame's flash while the slot is
    // being made.
    function renderPower(sum) {
        var heat = sum ? sum.Heat : null;
        var word = sum && typeof sum.StateWord === "string" ? sum.StateWord : "";
        els.halo.classList.toggle("lit", heat === "Forging");
        els.power.classList.toggle("forging", heat === "Forging");
        els.power.classList.toggle("waiting", heat === "Waiting");
        els.power.setAttribute("aria-pressed", sum && sum.IsEnabled === true ? "true" : "false");
        if (word) els.power.setAttribute("aria-description", word);
        else els.power.removeAttribute("aria-description");
        els.power.title = word ? word + "\n" + PW.Home_Card_Power : PW.Home_Card_Power;
        var flame = heat === "Forging" ? "lit" : heat === "Waiting" ? "cooling" : "cold";
        var making = !!sum && sum.IsInitializing === true;
        var key = flame + "|" + making;
        if (els.flame.getAttribute("data-key") !== key) {
            els.flame.setAttribute("data-key", key);
            els.flame.textContent = "";
            var f = Icons.flame(17, flame, 1.2);
            if (making) f.classList.add("flash");
            els.flame.appendChild(f);
        }
        if (els.word.textContent !== word) els.word.textContent = word;
    }

    // Driven by (2611-2804): a pill for each of the slot's MappedDevices in
    // a ListBox whose selection is the slot's SelectedMappedDevice. The
    // pills are made again when the devices change and kept as they are
    // when only a device's state does, so a pill keeps the pointer and the
    // focus while its light follows the device's input.
    function renderDevices(pad) {
        var list = devicesOf(pad);
        if (!sameList(drawn.pills.map(function (p) { return p.d; }), list)) {
            var had = els.list.contains(document.activeElement);
            els.list.textContent = "";
            drawn.pills = list.map(function (d) {
                var p = pill(d);
                els.list.appendChild(p.el);
                return p;
            });
            UI.upgrade(els.list);
            if (had) focusPill();
        }
        var sel = pad ? pad.SelectedMappedDevice : null;
        drawn.pills.forEach(function (p) { sync(p, p.d === sel); });
        // The list is one stop for Tab (ListBox, TabNavigation Once,
        // wpf ListBox.cs 63): the selected pill, else the first.
        var stop = null;
        drawn.pills.forEach(function (p) { if (p.d === sel) stop = p; });
        if (!stop && drawn.pills.length) stop = drawn.pills[0];
        drawn.pills.forEach(function (p) { p.el.tabIndex = p === stop ? 0 : -1; });
    }

    // A pill (2643-2804): the light, the name, then while connected a
    // hairline, the Bluetooth mark, the battery's meter, its level and the
    // word Low, or while not connected the words, and the X.
    function pill(d) {
        var p = { d: d };
        p.el = h("div", "pad-device");
        p.el.setAttribute("role", "option");
        p.dash = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        p.dash.setAttribute("class", "pad-device-dash");
        p.dash.setAttribute("aria-hidden", "true");
        p.dash.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "rect"));
        p.el.appendChild(p.dash);
        p.light = h("span", "pad-device-light");
        p.el.appendChild(p.light);
        p.name = h("span", "pad-device-name");
        p.el.appendChild(p.name);
        p.on = h("span", "pad-device-on");
        p.hair = h("span", "pad-device-hair");
        p.on.appendChild(p.hair);
        p.bt = h("span", "pad-device-bt");
        p.bt.title = PW.Pad_Transport_Bluetooth;
        p.bt.appendChild(Icons.line("bluetooth", 13, 2));
        p.on.appendChild(p.bt);
        p.meter = h("span", "pad-device-meter");
        p.meter.setAttribute("data-ui", "BatteryMeter");
        p.on.appendChild(p.meter);
        p.level = h("span", "pad-device-level");
        p.on.appendChild(p.level);
        p.low = h("span", "pad-device-low", PW.Pad_Battery_Low);
        p.on.appendChild(p.low);
        p.el.appendChild(p.on);
        p.off = h("span", "pad-device-off", PW.Home_Device_NotConnected);
        p.el.appendChild(p.off);
        // The X (2789-2799): CardCloseButton 22 round, 6 after the pill's
        // words. It is inside the list's one Tab stop, so Tab passes it.
        p.x = h("button", "ui-button card-close pad-unassign");
        p.x.type = "button";
        p.x.tabIndex = -1;
        p.x.title = PW.Pad_UnassignTooltip;
        p.x.setAttribute("aria-label", PW.Pad_UnassignTooltip);
        p.x.appendChild(Icons.line("close", 12, 2));
        p.x.addEventListener("click", function (e) {
            e.stopPropagation();
            askToUnassign(drawn.pad, d);
        });
        p.el.appendChild(p.x);
        // A press on the pill picks its device. The X takes its own press.
        p.el.addEventListener("click", function (e) {
            if (e.target instanceof Element && e.target.closest(".pad-unassign")) return;
            choosePill(p);
        });
        return p;
    }

    function sync(p, selected) {
        var d = p.d, online = d.IsOnline === true, low = d.BatteryLow === true;
        p.el.classList.toggle("selected", selected);
        p.el.setAttribute("aria-selected", selected ? "true" : "false");
        p.el.classList.toggle("offline", !online);
        p.el.classList.toggle("low", low);
        p.el.setAttribute("aria-label", typeof d.Name === "string" ? d.Name : "");
        if (d.IsBluetooth === true) p.el.setAttribute("aria-description", PW.Pad_Transport_Bluetooth);
        else p.el.removeAttribute("aria-description");
        p.light.classList.toggle("sending", d.IsSending === true);
        if (d.IsSending === true) p.light.title = PW.Home_Device_Sending;
        else p.light.removeAttribute("title");
        p.name.textContent = typeof d.Name === "string" ? d.Name : "";
        p.on.hidden = !online;
        p.off.hidden = online;
        p.hair.hidden = d.HasLinkOrBattery !== true;
        p.bt.hidden = d.IsBluetooth !== true;
        // BatteryMeter (2771-2772): the charge, or none, which draws nothing.
        var percent = typeof d.BatteryPercent === "number" ? String(d.BatteryPercent) : "-1";
        var charging = d.BatteryCharging === true ? "true" : "false";
        if (p.meter.getAttribute("data-percent") !== percent || p.meter.getAttribute("data-charging") !== charging
            || p.meter.getAttribute("data-low") !== String(low)) {
            p.meter.setAttribute("data-percent", percent);
            p.meter.setAttribute("data-charging", charging);
            p.meter.setAttribute("data-low", String(low));
            UI.refresh(p.meter);
        }
        p.level.hidden = d.HasBattery !== true;
        p.level.textContent = typeof d.BatteryText === "string" ? d.BatteryText : "";
        p.level.classList.toggle("low", low);
        if (typeof d.BatterySpoken === "string" && d.BatterySpoken) p.level.setAttribute("aria-label", d.BatterySpoken);
        else p.level.removeAttribute("aria-label");
        p.low.hidden = !low;
    }

    // The ListBox's selection is the slot's SelectedMappedDevice, both ways.
    function choosePill(p) {
        var pad = drawn.pad;
        if (!pad || pad.SelectedMappedDevice === p.d) return;
        write(pad, "SelectedMappedDevice", p.d);
    }

    function focusPill() {
        var stop = null;
        drawn.pills.forEach(function (p) { if (p.el.tabIndex === 0) stop = p; });
        if (stop) stop.el.focus();
    }

    // The ListBox's keys (wpf ListBox.cs 305-391): the arrows move to the
    // pill before or after and pick it, and Space picks the pill that has
    // the focus. Home, End, Page Up, Page Down and the text search are the
    // shared list's (controls/controls.js, listKeys). The search reads the
    // device's name, the pill's ToString (PadViewModel.cs,
    // MappedDeviceInfo). The pills stand in one line or wrap, and Up and Down take the
    // pill before and after, as they do in a single line.
    function listKey(e) {
        if (e.altKey || e.ctrlKey || e.metaKey || !drawn.pills.length) return;
        var at = -1;
        drawn.pills.forEach(function (p, i) { if (p.el === document.activeElement) at = i; });
        if (at < 0) return;
        var last = drawn.pills.length - 1;
        var to = e.key === "ArrowLeft" || e.key === "ArrowUp" ? Math.max(0, at - 1)
            : e.key === "ArrowRight" || e.key === "ArrowDown" ? Math.min(last, at + 1)
                : e.key === " " ? at : -1;
        if (to < 0) return;
        e.preventDefault();
        toPill(to, false);
    }

    function toPill(at, ctrl) {
        var p = drawn.pills[at];
        drawn.pills.forEach(function (q) { q.el.tabIndex = q === p ? 0 : -1; });
        p.el.focus();
        if (!ctrl) choosePill(p);
    }

    // The X on a pill (UnassignDevice_Click and AskToUnassign, PadPage.xaml.cs
    // 2637-2659): a device with no InstanceGuid is passed over. The question
    // names the device and the controller (UnassignQuestionFor, 2625-2629),
    // and a yes takes the device off the slot (MainWindow.xaml.cs 2497).
    // The detail PadForge adds under it is left out. It says that Hide from
    // Games and Consume Mapped Inputs turn off for a device that drives no
    // other controller. Hide from Games hides a device from the PC's games,
    // and Consume Mapped Inputs keeps its mapped keys and buttons from the
    // PC's programs. The PC never sees a device the box reads, so neither has
    // anything to do on a box.
    function askToUnassign(pad, d) {
        if (!pad || !d || typeof d.InstanceGuid !== "string" || !/[1-9a-f]/i.test(d.InstanceGuid)) return;
        var controller = (pad.OutputTypeDisplayName || "") + " #" + (pad.TypeInstanceLabel == null ? "" : pad.TypeInstanceLabel);
        var name = typeof d.Name === "string" ? d.Name : "";
        // ConfirmDialog (Views/ConfirmDialog.xaml 9-29): the question is the
        // title and what happens is the line under it. Cancel comes first
        // and has the focus.
        global.BoxDialogWindow.ask({
            title: PW.Pad_UnassignConfirmTitle,
            subtitle: S.format(PW.Pad_UnassignConfirm_Format, name, controller),
            cancel: PW.Common_Cancel,
            action: PW.Common_Unassign
        }).then(function (yes) {
            if (!yes || S.padOf(pad.PadIndex) !== pad || devicesOf(pad).indexOf(d) < 0) return;
            S.invoke(pad, "UnassignDeviceRequested", { Device: d.InstanceGuid });
        });
    }

    // More's menu (2570-2586), opened under it by MoreMenu_Click
    // (PadPage.xaml.cs 2226-2233): Copy, Paste and Copy From with their
    // tooltips, each enabled while the box offers its command, then Clear
    // All and Delete virtual controller in the danger ink. Paste reads this
    // computer's clipboard where the browser lets it (pad-kit.js
    // pasteFromComputer).
    function offers(obj, name) { return !!obj && Array.isArray(obj.$commands) && obj.$commands.indexOf(name) >= 0; }

    // The menu acts on the slot it opened for, so it goes with that slot or
    // the page.
    function closeMore() {
        if (moreMenu) moreMenu.close();
        moreMenu = null;
    }

    function openMore() {
        K = K || global.BoxPadKit;
        var pad = drawn.pad;
        if (!pad || !K) return;
        moreMenu = K.contextMenu(els.more, [
            {
                words: PW.Common_Copy, tip: PW.Pad_CopyTooltip,
                enabled: offers(pad, "CopySettingsCommand"),
                run: function () { S.invoke(pad, "CopySettingsCommand"); }
            },
            {
                words: PW.Common_Paste, tip: PW.Pad_PasteTooltip,
                enabled: offers(pad, "PasteSettingsCommand"),
                run: function () { K.pasteFromComputer(pad, "PasteSettingsText", "PasteSettingsCommand"); }
            },
            {
                words: PW.Pad_CopyFrom, tip: PW.Pad_CopyFromTooltip,
                enabled: offers(pad, "CopyFromCommand"),
                run: function () { S.invoke(pad, "CopyFromCommand"); }
            },
            K.MENU_SEPARATOR,
            {
                words: PW.Pad_ClearAll, tip: PW.Pad_ClearMappings, danger: true,
                enabled: offers(pad, "ClearAllMappings_Click"),
                run: function () { askToClearAll(pad); }
            },
            {
                // DeleteController_Click raises DeleteRequested with the
                // slot's index (PadPage.xaml.cs 2608-2612), and MainWindow
                // runs DeleteSlotDeferred on it (MainWindow.xaml.cs 2478),
                // which leaves this page for Home (4965-4967), as each page
                // does by itself once the box has sent its controllers
                // (shell.js, leaveGonePad).
                words: PW.Main_DeleteVC, danger: true,
                enabled: offers(S.root(), "DeleteSlotDeferred"),
                run: function () { S.invoke(S.root(), "DeleteSlotDeferred", { PadIndex: pad.PadIndex }); }
            }
        ]);
    }

    // ClearAllMappings_Click (PadPage.xaml.cs 4402-4423): ConfirmDialog
    // (Views/ConfirmDialog.xaml 9-29) asks with Clear Mappings as its title,
    // what goes as its line and Clear All on its button, Cancel first with
    // the focus. A yes runs the rest of the handler on the box:
    // ClearMappingsCommand, and on the Base layer the cancel of a mapping a
    // Bliss-Box port still owes the slot.
    function askToClearAll(pad) {
        global.BoxDialogWindow.ask({
            title: PW.Pad_ClearMappings,
            subtitle: PW.Pad_ClearMappingsConfirm,
            cancel: PW.Common_Cancel,
            action: PW.Pad_ClearAll
        }).then(function (yes) {
            if (yes && S.padOf(pad.PadIndex) === pad) S.invoke(pad, "ClearAllMappings_Click");
        });
    }

    // TakeFocus (PadPage.xaml.cs 2578-2589): the first control of the page,
    // or of a section, that can take the focus.
    function focusFirst(page) {
        if (sectionFocus.owed) {
            takeSectionFocus();
            return;
        }
        var all = page.querySelectorAll("button, select, input, textarea, a[href], [tabindex]");
        for (var i = 0; i < all.length; i++) {
            var el = all[i];
            if (el.disabled || el.tabIndex < 0 || !el.getClientRects().length) continue;
            el.focus();
            return;
        }
    }

    S.page("pad", {
        build: build,
        // The shell shows the page again for another slot's tag with no
        // hide between, and for this slot's pill, when the section shown
        // keeps its content.
        show: function () {
            var was = visible;
            watchPad();
            // A section that left the strip while another page showed has
            // given way, and the box's section for this slot is checked,
            // before the page mounts one.
            syncSections();
            visible = true;
            render();
            if (!was || !mounted || mounted.pad !== padEntry() || mounted.index !== picked) mountPicked();
            // The strip had no width while the page was away.
            showPicked();
            // Another controller's page starts at its top.
            if (shownSlot !== slotKey(padEntry())) root.scrollTop = 0;
            shownSlot = slotKey(padEntry());
        },
        hide: function () {
            visible = false;
            shownSlot = null;
            closeMore();
            if (K) K.dropMenuPress();
            unmountShown();
            if (host) host.textContent = "";
        },
        focusFirst: focusFirst
    });
})(window);
