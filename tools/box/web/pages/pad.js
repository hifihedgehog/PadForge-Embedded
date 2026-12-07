// The controller's page, #/pad/1: PadForge's pad page (Views/PadPage.xaml
// and PadPage.xaml.cs, bb59658c8) for the box's one controller. This file
// draws the header (PadPage.xaml 2275-2928): the type tile, the title, the
// Preset picker and the state pill on the first line, the Driven by line
// under it, and the strip of the six sections. Under the strip is the
// section host, which each section fills from its own file, pages/pad-*.js,
// once it has registered with
//
//   padforge.pad.section(index, { mount(el, pad), unmount() })
//
// index is PadForge's section number (PadPage.xaml 2868-2927): 0 Mappings,
// 1 Sticks & Triggers, 2 Rumble & Haptics, 3 Motion & Touch, 4 Lights &
// Sound, 5 Macros & Menus. When a strip button is checked, the page calls
// unmount() on the section shown before, empties the host, and calls
// mount() with the empty host and the slot's entry in the Pads list of the
// state (data/model.js), which is null until the box sends its state. The
// page mounts the shown section again when that entry becomes a different
// object, unmounts it while another page shows, and mounts it again on the
// way back. A section that has not registered shows its frame and its
// title. A section's button leaves the strip while the section has nothing
// for this controller, and the page then shows Mappings on its first tab,
// which Mappings opens through its toFirstTab(pad).
(function (global) {
    "use strict";

    var S = global.BoxShell, UI = global.BoxUI, Icons = global.BoxIcons;
    var W = S.words, h = S.h;
    var padforge = global.padforge = global.padforge || {};

    // PadForge's words (Resources/Strings/Strings.resx, line by key).
    var PW = {
        Pad_Preset: "Preset",                           // 2236
        Pad_DrivenBy: "Driven by",                      // 388
        Pad_Mappings: "Mappings",                       // 1901
        Pad_Section_KeysMouse: "Keys & Mouse",          // 5288
        Pad_Section_NotesControls: "Notes & Controls",  // 5289
        Pad_Section_Hands: "Hands",                     // 5290
        Pad_Section_Sticks: "Sticks & Triggers",        // 5291
        Pad_Section_Rumble: "Rumble & Haptics",         // 5292
        Pad_Section_Motion: "Motion & Touch",           // 5293
        Pad_Section_Lights: "Lights & Sound",           // 5294
        Pad_Section_Macros: "Macros & Menus"            // 5295
    };

    // The first section's name follows the slot's type (FirstSectionName,
    // ViewModels/PadViewModel.Sections.cs 446-452).
    function firstName(type) {
        return type === "keyboardmouse" ? PW.Pad_Section_KeysMouse
            : type === "midi" ? PW.Pad_Section_NotesControls
                : type === "vr" ? PW.Pad_Section_Hands : PW.Pad_Mappings;
    }

    // The strip's sections in PadForge's order, each with its icon: a line
    // icon at 16 with a 1.8 stroke (SectionIcon, PadPage.xaml 376-387), or
    // the stick's filled shape at 16 (SectionIconShape, 388-396).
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
    var mounted = null;   // { index, section } while one is mounted
    var visible = false;  // the page shows

    function padEntry() {
        // The box runs one controller, the first entry of the state's Pads.
        var model = padforge.model;
        var state = model && model.root && model.root();
        var pads = state && state.Pads;
        return pads && pads.length ? pads[0] : null;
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
            frame.appendChild(h("h2", "pad-section-title", sectionName(picked)));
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
        // Registers the section at index. A section that registers while
        // it shows is mounted at once.
        section: function (index, section) {
            sections[index] = section;
            if (visible && picked === index) mountPicked();
        },
        // The section that shows.
        get picked() { return picked; }
    };

    // The pickers' filter (PadViewModel.cs 1534-1834): what every picker of
    // inputs on the slot offers, in every section. The search is the
    // slot's MappingInputSearch, and narrows the pickers only while
    // Mappings is in its list, since its box is not on the page under the
    // picture (ApplyMappingPickerFilter, 1668-1693). The page holds that
    // view, and Mappings tells it here. The hidden devices are the slot's
    // HiddenPickerDeviceKeys, in any case (1577).
    var listShown = {};

    function slotKey(pad) { return pad && pad.PadIndex != null ? pad.PadIndex : 0; }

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
            (pad && Array.isArray(pad.HiddenPickerDeviceKeys) ? pad.HiddenPickerDeviceKeys : []).forEach(function (k) {
                if (typeof k === "string" && k.trim()) hidden[k.trim().toLowerCase()] = true;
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
        // Mappings says whether it shows its list.
        setListShown: function (pad, shown) { listShown[slotKey(pad)] = !!shown; }
    };

    // The shown section is mounted again whenever the slot's entry is a
    // different object from the one it was given: when a graph arrives,
    // the first and each one after the socket reconnects or the box
    // restarts, and when a new Pads list arrives. Each graph drops the
    // listeners of the one before (data/model.js, receive), so the root's
    // listener is added again with each.
    function checkPad() {
        if (visible && mounted && padEntry() !== mounted.pad) mountPicked();
    }
    function onRoot() {
        watchPad();
        syncSections();
        checkPad();
    }
    if (padforge.model && padforge.model.onGraph) padforge.model.onGraph(function (state) {
        watched = null;
        if (state && state.$id !== undefined) padforge.model.on(state, "*", onRoot);
        onRoot();
    });

    // Which sections show (SyncSectionVisibility, PadPage.xaml.cs
    // 1583-1596): a section's button shows while one of its tabs has
    // something to show for this controller (FirstAvailableTab, 1575-1581).
    // Each section's tabs in page order (PadViewModel.Sections.cs 62-70):
    var SECTION_TABS = [[0, 2, 17], [3, 4, 14], [5, 9, 6, 11, 16], [8, 10, 13], [7, 12], [1, 15]];

    // VirtualControllerType by value, for a box that sends the number.
    var TYPES = ["Xbox", "PlayStation", "Extended", "Midi", "KeyboardMouse", "Nintendo", "Vr"];

    // Whether a tab has something to show (IsTabAvailable, 1562-1570).
    // Output and Bass Shakers follow their slot-type gates. The picture,
    // Mappings, Macros and Menus are no group and always show. Every other
    // tab is a group that SyncTabVisibility shows or collapses on the
    // slot's type and on what it works out about the device picked in
    // Driven by (969-1361), which the box works out as PadForge does and
    // sends whole as the entry's SelectedDeviceCaps, each fact under its
    // local's name, so on the box PadForge's rule applies as written. A
    // fixture carries only the facts of the section it tests, and for it
    // a fact left out keeps its group up, as the strip kept all six
    // buttons before the box sent any: only a fact that is there collapses
    // a group.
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
        var type = typeof pad.OutputType === "number" ? TYPES[pad.OutputType] : pad.OutputType;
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
            default: return true;                                                          // 1567-1569
        }
    }

    // The entry the strip listens on, with the records under it whose
    // members it reads. A graph drops every listener, and the entry and
    // its records can each be replaced.
    var WATCHED_MEMBERS = { SelectedDeviceCaps: 1, OutputType: 1, ExtendedConfig: 1, OutputTabVisible: 1, RumbleAudioTabVisible: 1 };
    var watched = null;

    function watchPad() {
        var pad = padEntry();
        var caps = pad && pad.SelectedDeviceCaps, ext = pad && pad.ExtendedConfig;
        if (watched && watched.pad === pad && watched.caps === caps && watched.ext === ext) return;
        if (watched) watched.offs.forEach(function (off) { off(); });
        watched = { pad: pad, caps: caps, ext: ext, offs: [] };
        var model = padforge.model;
        function listen(obj, prop, fn) {
            if (obj && typeof obj === "object" && obj.$id !== undefined) watched.offs.push(model.on(obj, prop, fn));
        }
        listen(pad, "*", function (value, prop) {
            if (!WATCHED_MEMBERS[prop]) return;
            watchPad();
            syncSections();
        });
        listen(caps, "*", syncSections);
        listen(ext, "TriggerCount", syncSections);
    }

    function syncSections() {
        if (!els.buttons) return;
        var pad = padEntry();
        els.buttons.forEach(function (b, index) {
            b.hidden = !!pad && !SECTION_TABS[index].some(function (tab) { return tabShows(pad, tab); });
        });
        // A section that leaves the strip while it is picked gives way to
        // the controller's picture (EnsureSelectedTabAvailable, 1601-1608).
        if (els.buttons[picked].hidden) {
            if (sections[0] && sections[0].toFirstTab) sections[0].toFirstTab(pad);
            choose(0);
        }
    }

    // The header

    var els = {};
    var shownType = null, shownPresets = null, shownDevice = null;

    function sectionName(index) {
        return index === 0 ? firstName(S.slot().type) : SECTIONS[index].name;
    }

    function build(page) {
        root = page;
        page.classList.add("pad-page");
        var head = h("div", "pad-head");

        // Line 1 (PadPage.xaml 2276-2588): the type tile and the title, the
        // Preset, then the state pill.
        var line = h("div", "pad-line");
        var id = h("div", "pad-id");
        var dock = h("div", "pad-dock");
        els.tile = h("div", "pad-type-tile");
        dock.appendChild(els.tile);
        els.title = h("h1", "pad-title");
        els.typeName = h("span", "pad-type-name");
        els.title.appendChild(els.typeName);
        els.title.appendChild(h("span", "pad-instance", " #1"));
        dock.appendChild(els.title);
        id.appendChild(dock);

        var preset = h("div", "pad-preset");
        preset.appendChild(h("span", "pad-preset-label", PW.Pad_Preset));
        els.preset = h("select", "pad-preset-combo");
        els.preset.setAttribute("data-ui", "ComboBox");
        els.preset.setAttribute("data-closed-keys", "ignore");
        els.preset.setAttribute("aria-label", PW.Pad_Preset);
        els.preset.addEventListener("change", function () { S.choose(els.preset.value); });
        preset.appendChild(els.preset);
        id.appendChild(preset);
        line.appendChild(id);

        els.power = h("div", "state-pill pad-power");
        els.power.setAttribute("role", "status");
        els.flame = h("span", "pad-power-flame");
        els.power.appendChild(els.flame);
        els.word = h("span", "pad-power-word");
        els.power.appendChild(els.word);
        line.appendChild(els.power);
        head.appendChild(line);

        // Line 2 (PadPage.xaml 2590-2824): the devices that drive the
        // controller. The box's is the controller plugged into it.
        var devices = h("div", "pad-devices");
        var label = h("div", "pad-driven-label", PW.Pad_DrivenBy);
        label.id = "pad-driven-label";
        devices.appendChild(label);
        els.flow = h("div", "pad-device-flow");
        els.flow.setAttribute("role", "list");
        els.flow.setAttribute("aria-labelledby", label.id);
        devices.appendChild(els.flow);
        head.appendChild(devices);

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
            b.appendChild(h("span", "section-name"));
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

        S.on("status", render);
        S.on("profiles", render);
        S.on("pending", render);
        S.on("link", render);
        S.on("input", sensed);
        render();
        syncSections();
    }

    // A click on a section's button shows that section. A click on the one
    // already shown changes nothing, and its content keeps its scroll
    // (SectionBtn_Click, GoToSection and GoToTab with keepScroll,
    // PadPage.xaml.cs 2334-2356, 2425-2455).
    function pick(index) {
        if (index === picked && mounted) return;
        choose(index);
    }

    // Checks a section's button, and shows the section while the page
    // shows.
    function choose(index) {
        picked = index;
        els.buttons.forEach(function (b, i) { b.setAttribute("aria-checked", i === index ? "true" : "false"); });
        if (visible) mountPicked();
    }

    function render() {
        if (!root) return;
        var slot = S.slot();
        var s = S.status;
        var id = s && s.identity;

        // The type tile: the type's icon at 27 in a tile 46 square, ember
        // while the controller forges or waits, in its light while it forges
        // (PadPage.xaml 2300-2343).
        if (slot.type !== shownType) {
            shownType = slot.type;
            els.tile.textContent = "";
            if (slot.type) els.tile.appendChild(Icons.type(slot.type, 27));
            els.typeName.textContent = W.ControllerType[slot.type] || "";
            els.buttons[0].querySelector(".section-name").textContent = firstName(slot.type);
            for (var i = 1; i < SECTIONS.length; i++) els.buttons[i].querySelector(".section-name").textContent = SECTIONS[i].name;
        }
        els.tile.classList.toggle("lit", slot.heat === "Forging");
        els.tile.classList.toggle("warm", slot.heat === "Forging" || slot.heat === "Waiting");

        renderPresets(slot, id);

        // The state pill (PadPage.xaml 2443-2544): the flame and the state's
        // word, ember while the controller forges and gold while it waits.
        // The box cannot turn its controller off, so the pill takes no click.
        els.power.classList.toggle("forging", slot.heat === "Forging");
        els.power.classList.toggle("waiting", slot.heat === "Waiting");
        var heat = slot.heat === "Forging" ? "lit" : slot.heat === "Waiting" ? "cooling" : "cold";
        var flameKey = heat + "|" + slot.making;
        if (els.flame.getAttribute("data-key") !== flameKey) {
            els.flame.setAttribute("data-key", flameKey);
            els.flame.textContent = "";
            var flame = Icons.flame(17, heat, 1.2);
            if (slot.making) flame.classList.add("flash");
            els.flame.appendChild(flame);
        }
        els.word.textContent = slot.word;
        els.power.title = slot.word;

        renderDevice(s && s.pad);
    }

    // The Preset (PadPage.xaml 2360-2400): the identities of the slot's
    // type, the one asked for while a switch is pending, else the one the
    // box presents.
    function renderPresets(slot, id) {
        var list = S.presetsOf(slot.type);
        var current = S.pending || (id && id.id) || "";
        if (current && !list.some(function (p) { return p.id === current; })) {
            var extra = S.profiles.filter(function (p) { return p.id === current; })[0];
            if (extra) list = [extra].concat(list);
            else if (id && id.id === current) list = [{ id: id.id, name: id.name }].concat(list);
        }
        var key = list.map(function (p) { return p.id; }).join("|");
        if (key !== shownPresets) {
            shownPresets = key;
            els.preset.textContent = "";
            list.forEach(function (p) {
                var o = h("option", null, p.name);
                o.value = p.id;
                els.preset.appendChild(o);
            });
        }
        els.preset.value = current;
        UI.refresh(els.preset);
    }

    // The controller plugged into the box as a device pill (PadPage.xaml
    // 2643-2805), the selected one, since it is the only one. Its light is
    // ember while the controller sends input.
    function renderDevice(pad) {
        var key = pad ? pad.name + "|" + pad.vidpid : "";
        if (key === shownDevice) return;
        shownDevice = key;
        els.flow.textContent = "";
        els.light = null;
        if (!pad) return;
        var pill = h("div", "device-pill");
        pill.setAttribute("role", "listitem");
        pill.setAttribute("aria-label", pad.name);
        els.light = h("span", "device-light");
        pill.appendChild(els.light);
        pill.appendChild(h("span", "device-name", pad.name));
        els.flow.appendChild(pill);
        // A new device starts over (InputActivity.Forget).
        seen = null;
        lastActive = -Infinity;
        light(false);
    }

    // Whether the device sends input (Common/Input/InputActivity.cs): while
    // a button is held or a stick stands past half its throw
    // (IdleInputDetector.IsGamepadIdle, StickSlop 16384 of 32767), a trigger
    // past its slop (1024 of 65535), or for 350 ms after any axis moved past
    // the delta slop (1024 of 65535). The first look only notes where the
    // axes rest.
    var STICK_SLOP = 16384 / 32767, TRIGGER_SLOP = 1024 / 65535, DELTA_SLOP = 2 * 1024 / 65535, HOLD_MS = 350;
    var seen = null, lastActive = -Infinity, offTimer = null;

    function sensed(m) {
        if (!els.light) return;
        var now = Date.now();
        var axes = [m.lx || 0, m.ly || 0, m.rx || 0, m.ry || 0, (m.lt || 0) * 2, (m.rt || 0) * 2];
        var active = (m.lit && m.lit.length > 0)
            || Math.abs(axes[0]) > STICK_SLOP || Math.abs(axes[1]) > STICK_SLOP
            || Math.abs(axes[2]) > STICK_SLOP || Math.abs(axes[3]) > STICK_SLOP
            || (m.lt || 0) > TRIGGER_SLOP || (m.rt || 0) > TRIGGER_SLOP;
        if (seen) {
            for (var i = 0; i < axes.length; i++) {
                if (Math.abs(axes[i] - seen[i]) <= DELTA_SLOP) continue;
                active = true;
                seen[i] = axes[i];
            }
        } else {
            seen = axes;
        }
        if (active) lastActive = now;
        var on = now - lastActive <= HOLD_MS;
        light(on);
        clearTimeout(offTimer);
        if (on) offTimer = setTimeout(lightOff, HOLD_MS - (now - lastActive) + 1);
    }

    function light(on) {
        if (!els.light) return;
        els.light.classList.toggle("sending", on);
        els.light.title = on ? W.Home_Device_Sending : "";
    }

    function lightOff() {
        if (Date.now() - lastActive > HOLD_MS) light(false);
    }

    S.page("pad", {
        build: build,
        // The shell shows the page again when the controller's pill is
        // clicked on it, and the section shown keeps its content then.
        show: function () {
            var was = visible;
            // A section that left the strip while another page showed has
            // given way before the page mounts one.
            syncSections();
            visible = true;
            render();
            if (!was || !mounted) mountPicked();
        },
        hide: function () {
            visible = false;
            unmountShown();
            if (host) host.textContent = "";
        }
    });
})(window);
