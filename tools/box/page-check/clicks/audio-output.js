// Clicks the Audio group's Sound Output card (pages/pad-audio.js,
// PadPage.xaml 12677-13056) on a box with a DualSense: the test one that
// tools/linux-probe/uhid-persona.c makes. The run makes an
// Xbox controller holding that device, as Add a Controller's tiles make one
// (MainWindow.xaml.cs 6264-6281), opens its Lights & Sound section and
// reads each write back on a fresh connection. The page is the focused
// window throughout (focusPage), so a click moves the focus and raises blur
// as a person's does. What it checks:
// - The group shows for a device with a speaker, after Lighting, with the
//   card's head, and the line for a device with no speaker route hides
//   (12681-12714).
// - The section's opening asks the box to read the group's lists again
//   (RefreshAudioGroup, PadViewModel.cs 8631-8651), which makes the Mirror
//   Source list: System Default and then the render endpoints (7130-7191).
//   The box offers those of ALSA's cards whose sound can be taken off again
//   (model/shims/BoundaryAudioEndpoints.cs), a loopback card's, so the
//   speaker of the test sound card stays off the list.
// - Master Volume's box, its slider, whose value reaches the whole member
//   as WPF's binding converts it, and its reset (7209-7228, 7307-7308).
// - The mirror's switch, which enables Mirror Source's picker, and its
//   reset (7100-7104, PadPage.xaml 12761).
// - The More row and its words (12739-12743).
// - Mirror Source's picker asks for the list each time it opens
//   (PadPage.xaml.cs 2681-2684). A saved Id the box does not have comes in
//   as (Unavailable Device), picking System Default writes "", the next
//   opening takes the stale item off (PadViewModel.cs 7156-7189), and the
//   reset writes "" (6956-6957). The run writes the stale Id itself, as a
//   saved setting for a device that is gone would carry it.
// - Headphone Volume's box, slider and reset (DeviceSlotConfig.cs 667-677
//   at 04fa34486), and the buffer's row hidden for a DualSense on USB.
// - Output Path's six items, Headphones + Speaker among them for this
//   device, its tooltip for the DualSense family, two picks and its reset.
// - Test, enabled while a device is picked, and Stop All Sounds go to the
//   box, which answers after them (7287-7305). PadForge finds a wired
//   DualSense's speaker by the container its HID node shares with its
//   sound card (AudioPassthroughService.cs 3882-3929 and 4091-4110). The
//   test DualSense has no sound card, so the speaker's sink is not found
//   and Test plays nothing there. sony-speaker.js runs pads that have one.
// - The card's Reset All from changed values (7326-7358).
// The controller is deleted at the end, whatever happened before. Run it
// with the settings copied first and put back after, and with the test
// DualSense and the test sound card (tools/linux-probe/usb-sound-card.py)
// running. The notes name no device.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var startHash = location.hash, made = [], focused = false, padId = null, cfgId = null, moreWasOpen = null, heard = null;
    // The names SDL gives the test DualSense: its PS5 driver's own, or the
    // persona's strings.
    var NAMES = ["DualSense Wireless Controller", "PadForge Test pad"];
    var RSQUO = String.fromCharCode(0x2019);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        header: "Audio", // 4327
        section: "Lights & Sound", // 5294
        chip: "This device", // 1981
        resetAll: "Reset Audio", // 2087 with 4327
        master: "Master Volume", // 4335
        masterReset: "Reset Master Volume", // 4336
        mirror: "Mirror System Audio to the Controller Speaker", // 4359
        mirrorReset: "Reset Audio Mirror", // 4882
        more: "More", // 79
        moreHint: "Mirror Source, Headphone Volume, buffer, Output Path", // 4329
        source: "Mirror Source", // 4331
        sourceReset: "Reset Mirror Source", // 4362
        systemDefault: "System Default", // 4333
        unavailable: "(Unavailable Device)", // 4334
        headphone: "Headphone Volume", // 5422
        headphoneReset: "Reset Headphone Volume", // 5424
        buffer: "Audio Buffer Length", // 2367
        path: "Output Path", // 5487
        pathReset: "Reset Output Path", // 5494
        pathTip: "Where the controller plays its audio. Default keeps the firmware" + RSQUO + "s own routing and plays " +
            "PadForge sounds on the speaker. Headphones + Speaker plays mono on the headset side, a firmware limit. Over " +
            "Bluetooth this mode plays through the headphones only. Follow Headphone Jack switches to headphones when " +
            "something is plugged into the controller and back to the speaker when unplugged. With no jack reading " +
            "available it behaves like Default.", // 5488
        test: "Test", // 4337
        testTip: "Play a short beep on the selected output device", // 4338
        stopAll: "Stop All Sounds", // 4339
        stopAllTip: "Stop every macro sound on this pad" // 4340
    };
    var PATHS = ["Automatic", "StereoHeadset", "MonoHeadset", "HeadsetAndSpeaker", "SpeakerOnly", "FollowHeadphoneJack"];
    var GONE = "padforge-gone", OPEN_GONE = "padforge-gone-open";
    // The test sound card's one name and what the Ids of its endpoints hold.
    var SOUND_CARD = "Test Sound:USB Audio", SOUND_CARD_ID = "CARD=Sound,";
    // The box's outputs in the Mirror Source list, each as "|", its Id, "="
    // and its name, as the list holds them after System Default
    // (PadViewModel.cs 7478-7483). None where the box has no loopback card.
    // Read when the section opens and expected in each later list.
    var ENDPOINTS = null, nEndpoints = 0;

    function list(v) { return Array.isArray(v) ? v : []; }
    function rec(line, check) { out.records.push({ line: line, check: check }); }
    function P() { return M.byId(padId); }
    function C() { return M.byId(cfgId); }
    function lights() { return document.querySelector("#pad-section-host .lights-section"); }
    function group() { var l = lights(); return l && l.querySelector('[data-name="TabAudio"]'); }
    function card() { var g = group(); return g && g.querySelector(".audio-card"); }
    function shown(el) { if (!el) return false; var r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; }
    function one(scope, sel, what) {
        var e = scope && scope.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e;
    }
    function same(o, props, want) { return !!o && props.every(function (p, i) { return o[p] === want[i]; }); }
    function deref(f, v) { return v && typeof v === "object" && v.$ref !== undefined ? f.obj(v.$ref) : v; }

    // The members of an object hold want on the page's model, then on a
    // fresh connection.
    async function holds(id, props, want, what) {
        try {
            await B.waitFor(function () { return same(M.byId(id), props, want); }, 6000, what);
        } catch (e) {
            var c = M.byId(id);
            throw new Error(String(e && e.message || e) + ": the page's model reads " + props.map(function (p) { return c && c[p]; }).join(","));
        }
        var f = await B.fresh(), o = f.obj(id);
        if (!same(o, props, want))
            throw new Error(what + ": a fresh connection reads " + props.map(function (p) { return o && o[p]; }).join(","));
    }
    // The Mirror Source list as Id=Name pairs, on the page's model or a
    // fresh graph.
    function sourcesText(f) {
        return list(f ? f.get(padId, "MirrorSourceOptions") : P().MirrorSourceOptions).map(function (e) {
            e = f ? deref(f, e) : e;
            return e && typeof e === "object" ? e.Id + "=" + e.Name : "?";
        }).join("|");
    }
    // The list's items between System Default and its last item: the
    // box's outputs, each a playback endpoint's Id with a name. null while
    // one of them is something else.
    function endpointsOf(opts) {
        var mid = opts.slice(1, -1);
        return mid.every(function (e) {
            return e && typeof e === "object" && String(e.Id).indexOf("playback:") === 0 && typeof e.Name === "string" && e.Name.length > 0;
        }) ? mid.map(function (e) { return "|" + e.Id + "=" + e.Name; }).join("") : null;
    }
    async function sourcesAre(want, what) {
        await B.waitFor(function () { return sourcesText() === want; }, 6000, what);
        var f = await B.fresh(), got = sourcesText(f);
        if (got !== want) throw new Error(what + ": a fresh connection reads " + got);
    }
    async function realClick(el, what) {
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // A row of the card by its slider's or picker's name.
    function rowOf(sel, what) {
        var c = card(), e = c && c.querySelector(sel);
        if (!e) throw new Error("no " + what);
        return e.closest(".setting-row");
    }
    function sliderIn(row, what) { return one(row, "input.ui-slider", what + "'s slider"); }
    function boxIn(row, what) { return one(row, "input.field-value-edit", what + "'s box"); }
    function resetIn(row, tip, what) {
        var b = one(row, 'button[data-ui="ResetButton"]', what + "'s reset");
        if (b.title !== tip) throw new Error(what + "'s reset reads " + JSON.stringify(b.title));
        return b;
    }
    function asked(command) { return heard.got.filter(function (g) { return g.command === command && g.id === padId; }).length; }
    function popupItems() {
        var p = document.querySelector(".ui-combo-popup");
        return p ? Array.prototype.slice.call(p.querySelectorAll(".ui-combo-item")) : [];
    }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 300000);
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph's controllers and devices");
        if (S.navItems().length) throw new Error("the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        var rows = list(M.root().Devices.Devices).filter(function (r) {
            return r && r.IsOnline === true && r.IsHiddenFromList !== true && NAMES.indexOf(r.ProductName) >= 0;
        });
        out.notes.push("connected rows by the test DualSense's names: " + rows.length);
        if (rows.length !== 1) throw new Error(rows.length + " connected rows carry the test DualSense's names, not 1");
        // The box lists the test sound card's microphone among the devices
        // some seconds after the card is there.
        await B.waitFor(function () {
            return list(M.root().Devices.Devices).some(function (r) { return r && r.IsOnline === true && r.ProductName === SOUND_CARD; });
        }, 20000, "the test sound card's microphone among the devices");

        B.step("making the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(rows[0].InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems().map(function (n) { return n.PadIndex; });
        var pi = made[0];
        var pad = await B.waitFor(function () {
            var p = S.padOf(pi);
            return p && p.SelectedDeviceCaps && p.SelectedDeviceCaps.hasAudio === true && p.DeviceConfig && typeof p.DeviceConfig === "object" && p;
        }, 15000, "the controller's device with the Audio group");
        padId = pad.$id;
        cfgId = pad.DeviceConfig.$id;
        out.notes.push("made slot " + pi + ", whose device has the Audio group");
        // Each slot keeps one PadViewModel for the program's life
        // (MainViewModel.cs 142-145), which reads the Mirror Source list
        // itself when a device is picked while Lights & Sound is its
        // section (PadViewModel.cs 1916), so the list may hold items before
        // the page opens the section. A saved source no item has, set
        // first, shows the section's refresh: the list comes to hold it as
        // (Unavailable Device) (7156-7158).
        M.set(pad, "SelectedMirrorSourceId", OPEN_GONE);
        await holds(cfgId, ["AudioMirrorSourceId"], [OPEN_GONE], "a saved source the list does not hold");
        if (sourcesText().indexOf(OPEN_GONE) >= 0) throw new Error("the list holds the source before the section opens: " + sourcesText());
        out.notes.push("Mirror Source items before the section opens: " + list(pad.MirrorSourceOptions).length);

        // -- The section opens: the group, its head and the list --
        heard = B.asks(["RefreshAudioGroup", "RefreshMirrorSources", "SoundTestCommand", "SoundStopAllCommand"]);
        await B.focusPage(true);
        focused = true;
        location.hash = "#/pad/" + (pi + 1);
        // The section's button by its name once the page draws it, clicked
        // once the controller's tab rests, as key-colors.js clicks it: a
        // click while the box still settles a new controller's tab is taken
        // back by the box's answer (pages/pad.js, followsBox).
        var strip = await B.waitFor(function () {
            var b = Array.prototype.filter.call(document.querySelectorAll(".section-strip-button"), function (x) {
                var n = x.querySelector(".section-name");
                return n && n.textContent === W.section && shown(x);
            });
            return b.length === 1 && b[0];
        }, 10000, "the Lights & Sound button");
        var restFrom = Date.now(), lastTab = pad.SelectedConfigTab;
        await B.waitFor(function () {
            if (pad.SelectedConfigTab !== lastTab) { lastTab = pad.SelectedConfigTab; restFrom = Date.now(); }
            return window.padforge.pad.sentTab(pad) === -1 && Date.now() - restFrom >= 1000;
        }, 10000, "the controller's tab at rest");
        B.click(strip, W.section);
        await B.waitFor(function () { return strip.getAttribute("aria-checked") === "true"; }, 5000, "the Lights & Sound button pressed");
        B.step("the group");
        await B.waitFor(function () { return shown(card()); }, 10000, "the Sound Output card");
        await B.ownOffer();
        var tiles = Array.prototype.slice.call(lights().querySelectorAll(".bare-group-box[data-name]"));
        var names = tiles.map(function (t) { return t.getAttribute("data-name"); });
        if (names.indexOf("TabAudio") !== names.indexOf("TabLighting") + 1 || names.indexOf("TabLighting") < 0)
            throw new Error("the section's groups are " + names.join(", "));
        if (group().getAttribute("aria-label") !== W.header) throw new Error("the group is named " + group().getAttribute("aria-label"));
        var c = card();
        var title = one(c, ".card-head .hero-card-title", "the card's title");
        if (title.textContent !== W.header) throw new Error("the card's title reads " + title.textContent);
        // A device with the sound chain adds how its sound travels to the
        // title's tooltip (12683-12697).
        if (title.title.split("\n\n").length !== 2) throw new Error("the title's tooltip has " + title.title.split("\n\n").length + " paragraphs");
        var chip = one(c, ".card-head .card-head-chip", "the card's chip");
        if (chip.textContent !== W.chip) throw new Error("the chip reads " + chip.textContent);
        var resetAll = one(c, '.card-head button[data-ui="ResetAllButton"]', "the card's Reset All");
        if (resetAll.title !== W.resetAll) throw new Error("Reset All's tooltip reads " + resetAll.title);
        // The speaker glyph E767 at 24, drawn by its stand-in
        // (controls/controls.js, KIND_GLYPHS).
        var glyph = one(c, ".card-head .part-icon-glyph svg.kind-icon", "the head's glyph");
        if ((glyph.getAttribute("data-glyph") || "").charCodeAt(0) !== 0xE767 || glyph.getAttribute("data-size") !== "24" || !glyph.querySelector("path"))
            throw new Error("the head's glyph is not the speaker drawn at 24");
        var noRoute = c.querySelector(":scope > .card-description");
        if (!noRoute || shown(noRoute)) throw new Error("the no-route line " + (noRoute ? "shows" : "is missing") + " for a device with a speaker");
        await B.waitFor(function () { return asked("RefreshAudioGroup") >= 1; }, 5000, "the section's RefreshAudioGroup");
        try {
            ENDPOINTS = (await B.waitFor(function () {
                var t = sourcesText().split("|"), ends = endpointsOf(list(P().MirrorSourceOptions));
                return t[0] === "=" + W.systemDefault && t[t.length - 1] === OPEN_GONE + "=" + W.unavailable && ends !== null && { ends: ends };
            }, 6000, "the list after the section opens")).ends;
        } catch (e) {
            throw new Error(String(e && e.message || e) + ": it holds " + JSON.stringify(sourcesText()));
        }
        if (ENDPOINTS.indexOf(SOUND_CARD_ID) >= 0)
            throw new Error("the list offers the test sound card's speaker, whose sound cannot be taken off again: " + ENDPOINTS);
        nEndpoints = ENDPOINTS.split("|").length - 1;
        await sourcesAre("=" + W.systemDefault + ENDPOINTS + "|" + OPEN_GONE + "=" + W.unavailable, "the list after the section opens");
        out.notes.push("the section's opening asked RefreshAudioGroup " + asked("RefreshAudioGroup") + " times, and the list came to "
            + "hold System Default, " + nEndpoints + " outputs with a loopback, the test sound card's speaker not among them, and the "
            + "saved source as (Unavailable Device)");
        // Back to System Default for the card's own checks. The stale item
        // stays until the list is made again.
        M.set(P(), "SelectedMirrorSourceId", "");
        await holds(cfgId, ["AudioMirrorSourceId"], [""], "System Default again");

        // -- Master Volume --
        B.step("Master Volume");
        var mRow = rowOf('input.ui-slider[aria-label="' + W.master + '"]', "Master Volume's slider");
        await holds(padId, ["SoundMasterVolume"], [100], "Master Volume at the start");
        await B.typeThenLeave(boxIn(mRow, "Master Volume"), "37", "Master Volume's box");
        await holds(padId, ["SoundMasterVolume"], [37], "Master Volume 37 from its box");
        // The slider snaps to a tenth (DzSlider, 10664-10671) and the member
        // is whole: 42.5 goes to 42 and 43.5 to 44, a half to the even
        // neighbor.
        await B.slide(sliderIn(mRow, "Master Volume"), 42.5, "Master Volume's slider");
        await holds(padId, ["SoundMasterVolume"], [42], "Master Volume 42 from 42.5 on its slider");
        await B.slide(sliderIn(mRow, "Master Volume"), 43.5, "Master Volume's slider");
        await holds(padId, ["SoundMasterVolume"], [44], "Master Volume 44 from 43.5 on its slider");
        B.click(resetIn(mRow, W.masterReset, "Master Volume"), "Master Volume's reset");
        await holds(padId, ["SoundMasterVolume"], [100], "Master Volume's reset");
        if (boxIn(mRow, "Master Volume").value !== "100") throw new Error("Master Volume's box reads " + boxIn(mRow, "Master Volume").value + " after the reset");
        rec(12716, "Master Volume's box writes 37, its slider 42 at 42.5 and 44 at 43.5, a half going to the even neighbor as "
            + "WPF's binding converts a double, and its reset puts 100 back. Read on a fresh connection");

        // -- The mirror's switch --
        B.step("the mirror");
        var swInput = one(c, 'label.switch-check-box input[type="checkbox"][aria-label="' + W.mirror + '"]', "the mirror's switch");
        var swBox = swInput.closest("label.switch-check-box"), swRow = swBox.closest(".setting-row");
        var picker = one(c, 'select[aria-label="' + W.source + '"]', "Mirror Source's picker");
        await holds(cfgId, ["AudioPassthroughEnabled"], [false], "the mirror at the start");
        if (!picker.disabled) throw new Error("Mirror Source's picker is enabled with the mirror off");
        await realClick(swBox, "the mirror's switch");
        await holds(cfgId, ["AudioPassthroughEnabled"], [true], "the mirror on from its switch");
        await B.waitFor(function () { return !picker.disabled && !picker.boxCombo.box.disabled; }, 3000, "Mirror Source's picker enabled");
        B.click(resetIn(swRow, W.mirrorReset, "the mirror"), "the mirror's reset");
        await holds(cfgId, ["AudioPassthroughEnabled"], [false], "the mirror's reset");
        await B.waitFor(function () { return picker.disabled && picker.boxCombo.box.disabled; }, 3000, "Mirror Source's picker disabled again");
        if (swInput.checked) throw new Error("the switch shows on after the reset");
        rec(12728, "the mirror's switch writes true and enables Mirror Source's picker, and its reset writes false and disables "
            + "it again. Read on a fresh connection");

        // -- More --
        B.step("More");
        var more = one(c, ".more-row", "the card's More row");
        var words = [one(more, ".fold-header", "More's header").textContent, one(more, ".fold-hint", "More's hint").textContent];
        if (words[0] !== W.more || words[1] !== W.moreHint) throw new Error("More's words are " + JSON.stringify(words));
        moreWasOpen = more.classList.contains("expanded");
        if (!moreWasOpen) {
            B.click(one(more, ".fold-head", "More's head"), "More's head");
            await B.waitFor(function () { return more.classList.contains("expanded") && shown(picker.boxCombo.box); }, 4000, "More to open");
        }

        // -- Mirror Source --
        B.step("Mirror Source");
        var sRow = picker.closest(".setting-row");
        var sLabel = one(sRow, ".dz-label", "Mirror Source's label");
        if (sLabel.textContent !== W.source || !sLabel.classList.contains("dz-sub-label"))
            throw new Error("Mirror Source's label reads " + sLabel.textContent + " as " + sLabel.className);
        if (B.comboShows(picker) !== W.systemDefault) throw new Error("Mirror Source shows " + B.comboShows(picker));
        await realClick(swBox, "the mirror's switch");
        await holds(cfgId, ["AudioPassthroughEnabled"], [true], "the mirror on again");
        await B.waitFor(function () { return !picker.boxCombo.box.disabled; }, 3000, "Mirror Source's picker enabled");
        M.set(P(), "SelectedMirrorSourceId", GONE);
        await holds(cfgId, ["AudioMirrorSourceId"], [GONE], "a saved source the box does not have");
        await holds(padId, ["SelectedMirrorSourceId"], [GONE], "the picker's Id");
        if (B.comboShows(picker) === W.systemDefault || sourcesText().indexOf(GONE + "=") >= 0)
            throw new Error("Mirror Source shows " + B.comboShows(picker) + " with the list " + sourcesText() + " for an Id it does not list");
        var asksBefore = asked("RefreshMirrorSources");
        await B.openList(picker.boxCombo.box, "Mirror Source's picker");
        await B.waitFor(function () { return asked("RefreshMirrorSources") === asksBefore + 1; }, 3000, "the picker's RefreshMirrorSources");
        await sourcesAre("=" + W.systemDefault + ENDPOINTS + "|" + GONE + "=" + W.unavailable, "the list with the gone source");
        // Before the box made the list again its last item was the other
        // gone source, which reads the same words. The page draws the new
        // list with its last item picked once it has the box's change,
        // since the picked Id is that item's.
        var items, count = nEndpoints + 2;
        try {
            items = await B.waitFor(function () {
                var it = popupItems();
                return it.length === count && it[count - 1].classList.contains("selected") && it;
            }, 4000, "the open list's last item picked");
        } catch (e) {
            var now = popupItems();
            throw new Error(String(e && e.message || e) + ": the open list holds " + now.length + " items, picked at "
                + now.map(function (it) { return it.classList.contains("selected"); }).indexOf(true));
        }
        if (items[count - 1].textContent !== W.unavailable) throw new Error("the open list's last item reads " + items[count - 1].textContent);
        for (var q = 1; q <= nEndpoints; q++) {
            if (items[q].textContent !== list(P().MirrorSourceOptions)[q].Name)
                throw new Error("the open list's item " + (q + 1) + " does not read its playback device's name");
        }
        if (B.comboShows(picker) !== W.unavailable) throw new Error("Mirror Source shows " + B.comboShows(picker));
        await B.listAtRest("Mirror Source's picker");
        // The list opens with the picked item in its middle (controls.js,
        // highlightPicked), and its view is 200 tall (App.xaml 307), so
        // System Default is scrolled to first where the list is taller, as
        // the kit's comboPick scrolls to an item.
        var view = items[0].closest(".ui-combo-list");
        if (view && items[0].offsetTop < view.scrollTop) {
            view.scrollTop = 0;
            await B.sleep(30);
        }
        B.click(items[0], "System Default in the open list", { noScroll: true });
        await holds(cfgId, ["AudioMirrorSourceId"], [""], "System Default picked");
        await holds(padId, ["SelectedMirrorSourceId"], [""], "the picker's Id after the pick");
        // The stale item stays until the list is made again.
        if (sourcesText() !== "=" + W.systemDefault + ENDPOINTS + "|" + GONE + "=" + W.unavailable) throw new Error("the list reads " + sourcesText() + " before it opens again");
        await B.openList(picker.boxCombo.box, "Mirror Source's picker");
        await B.waitFor(function () { return asked("RefreshMirrorSources") === asksBefore + 2; }, 3000, "the picker's second RefreshMirrorSources");
        await sourcesAre("=" + W.systemDefault + ENDPOINTS, "the list without the gone source");
        await B.waitFor(function () { return popupItems().length === nEndpoints + 1; }, 4000, "the open list without the gone source");
        picker.boxCombo.close();
        if (B.comboShows(picker) !== W.systemDefault) throw new Error("Mirror Source shows " + B.comboShows(picker));
        M.set(P(), "SelectedMirrorSourceId", GONE);
        await holds(cfgId, ["AudioMirrorSourceId"], [GONE], "the gone source again");
        B.click(resetIn(sRow, W.sourceReset, "Mirror Source"), "Mirror Source's reset");
        await holds(cfgId, ["AudioMirrorSourceId"], [""], "Mirror Source's reset");
        await holds(padId, ["SelectedMirrorSourceId"], [""], "the picker's Id after the reset");
        B.click(resetIn(swRow, W.mirrorReset, "the mirror"), "the mirror's reset");
        await holds(cfgId, ["AudioPassthroughEnabled"], [false], "the mirror off");
        rec(12748, "Mirror Source's picker asks the box for its list each time it opens: with a saved Id the box does not have, "
            + "the list grows to System Default, the box's outputs with a loopback by name and (Unavailable Device), and the picker "
            + "shows the last, picking System Default writes \"\", the next opening takes the stale item off and keeps those outputs, "
            + "and the reset writes \"\". Read on a fresh connection");

        // -- Headphone Volume and the buffer --
        B.step("Headphone Volume");
        var hRow = rowOf('input.ui-slider[aria-label="' + W.headphone + '"]', "Headphone Volume's slider");
        if (!shown(hRow)) throw new Error("Headphone Volume is hidden for a device with a headphone jack");
        await holds(cfgId, ["HeadphoneVolume"], [100], "Headphone Volume at the start");
        await B.typeThenLeave(boxIn(hRow, "Headphone Volume"), "55", "Headphone Volume's box");
        await holds(cfgId, ["HeadphoneVolume"], [55], "Headphone Volume 55 from its box");
        await B.slide(sliderIn(hRow, "Headphone Volume"), 60, "Headphone Volume's slider");
        await holds(cfgId, ["HeadphoneVolume"], [60], "Headphone Volume 60 from its slider");
        B.click(resetIn(hRow, W.headphoneReset, "Headphone Volume"), "Headphone Volume's reset");
        await holds(cfgId, ["HeadphoneVolume"], [100], "Headphone Volume's reset");
        rec(12977, "Headphone Volume's box writes 55, its slider 60, and its reset puts 100 back. Read on a fresh connection");
        var bRow = rowOf('input.ui-slider[aria-label="' + W.buffer + '"]', "the buffer's slider");
        if (shown(bRow) || P().SelectedDeviceHasDs5AudioBuffer !== false)
            throw new Error("the buffer's row " + (shown(bRow) ? "shows" : "hides") + " with SelectedDeviceHasDs5AudioBuffer " + P().SelectedDeviceHasDs5AudioBuffer);
        out.notes.push("the buffer's row is hidden for a DualSense on USB, as SelectedDeviceHasDs5AudioBuffer is false");

        // -- Output Path --
        B.step("Output Path");
        var path = one(c, 'select[aria-label="' + W.path + '"]', "Output Path's picker");
        var oRow = path.closest(".setting-row");
        var values = Array.prototype.map.call(path.options, function (o) { return o.value; });
        if (values.join(",") !== PATHS.join(",")) throw new Error("Output Path's items are " + values.join(","));
        if (path.options[3].hidden || path.options[3].disabled) throw new Error("Headphones + Speaker is hidden for a device with that path");
        if (path.getAttribute("data-tip") !== W.pathTip) throw new Error("Output Path's tooltip is missing for a DualSense");
        await holds(cfgId, ["AudioOutputPath"], ["Automatic"], "Output Path at the start");
        await B.comboPick(path, function (o) { return o.value === "SpeakerOnly"; }, "Output Path's picker");
        await holds(cfgId, ["AudioOutputPath"], ["SpeakerOnly"], "Speaker Only picked");
        await B.comboPick(path, function (o) { return o.value === "HeadsetAndSpeaker"; }, "Output Path's picker");
        await holds(cfgId, ["AudioOutputPath"], ["HeadsetAndSpeaker"], "Headphones + Speaker picked");
        B.click(resetIn(oRow, W.pathReset, "Output Path"), "Output Path's reset");
        await holds(cfgId, ["AudioOutputPath"], ["Automatic"], "Output Path's reset");
        if (B.comboShows(path) !== "Default") throw new Error("Output Path shows " + B.comboShows(path) + " after the reset");
        rec(13029, "Output Path lists its six items with Headphones + Speaker for a device with that path, carries its tooltip "
            + "for the DualSense family, writes Speaker Only and Headphones + Speaker as picked, and its reset puts Automatic "
            + "back. Read on a fresh connection");

        // -- Test and Stop All Sounds --
        B.step("Test and Stop All Sounds");
        var buttons = c.querySelectorAll(".audio-test-row > button");
        if (buttons.length !== 2) throw new Error(buttons.length + " buttons in the Test row");
        var test = buttons[0], stop = buttons[1];
        if (test.textContent !== W.test || test.title !== W.testTip) throw new Error("Test reads " + test.textContent + " / " + test.title);
        if (stop.textContent !== W.stopAll || stop.title !== W.stopAllTip) throw new Error("Stop All reads " + stop.textContent + " / " + stop.title);
        if (P().HasSelectedDevice !== true || test.disabled) throw new Error("Test is disabled while a device is picked");
        B.click(test, "Test");
        await B.waitFor(function () { return asked("SoundTestCommand") === 1; }, 3000, "Test's command");
        B.click(stop, "Stop All Sounds");
        await B.waitFor(function () { return asked("SoundStopAllCommand") === 1; }, 3000, "Stop All's command");
        // The box answers after both: a fresh connection still reads the pad.
        await holds(padId, ["SoundMasterVolume", "HasSelectedDevice"], [100, true], "the pad after Test and Stop All");
        // A call the box does not have, whose refusal the box's log must
        // show beside no refusal of the run's own calls (Channel.cs,
        // Invoke). The log is read after the run.
        M.invoke(P(), "BoxAudioControlCall");
        out.notes.push("asked the box for BoxAudioControlCall, which it does not have, as the log's control");
        rec(13048, "Test is enabled while a device is picked and sends SoundTestCommand once. The box's log for the run holds "
            + "no refusal of it beside the control call's, and the box answers after it on a fresh connection. By PadForge's "
            + "source nothing plays: the speaker's sink finds no endpoint with the pad's container, since none of the box's "
            + "endpoints carries one");
        rec(13051, "Stop All Sounds sends SoundStopAllCommand once. The box's log for the run holds no refusal of it beside "
            + "the control call's, and the box answers after it on a fresh connection");

        // -- Reset All --
        B.step("Reset All");
        await B.typeThenLeave(boxIn(mRow, "Master Volume"), "30", "Master Volume's box");
        await holds(padId, ["SoundMasterVolume"], [30], "Master Volume 30");
        await realClick(swBox, "the mirror's switch");
        await holds(cfgId, ["AudioPassthroughEnabled"], [true], "the mirror on");
        M.set(P(), "SelectedMirrorSourceId", GONE);
        await holds(cfgId, ["AudioMirrorSourceId"], [GONE], "the gone source");
        await B.typeThenLeave(boxIn(hRow, "Headphone Volume"), "40", "Headphone Volume's box");
        await holds(cfgId, ["HeadphoneVolume"], [40], "Headphone Volume 40");
        await B.comboPick(path, function (o) { return o.value === "SpeakerOnly"; }, "Output Path's picker");
        await holds(cfgId, ["AudioOutputPath"], ["SpeakerOnly"], "Speaker Only");
        // Two members the card's Reset All puts back that it does not draw
        // here: the buffer, which shows for a DualSense on Bluetooth alone,
        // and the limiter, whose line stands in the card's fold list.
        M.set(C(), "Ds5AudioBufferLength", 64);
        M.set(C(), "AudioLimiterEnabled", false);
        // The mirror's Engage gate, whose rows follow: it gates the
        // haptic-tone pads alone (DeviceSlotConfig.cs 303-307 at
        // 04fa34486), so on a DualSense it changes nothing else.
        M.set(C(), "AudioMirrorEngageMode", "Rumble");
        M.set(C(), "AudioMirrorEngageReleaseMs", 800);
        await holds(cfgId, ["Ds5AudioBufferLength", "AudioLimiterEnabled", "AudioMirrorEngageMode", "AudioMirrorEngageReleaseMs"],
            [64, false, "Rumble", 800], "the buffer, the limiter and the Engage gate changed");
        // By the real mouse, with the focus in Headphone Volume's box or
        // the picker: a press takes the focus before the click, as WPF's
        // button does (ButtonBase.cs 413-422).
        await realClick(resetAll, "the card's Reset All");
        await holds(padId, ["SoundMasterVolume", "SelectedMirrorSourceId"], [100, ""], "Reset All on the pad");
        await holds(cfgId, ["AudioPassthroughEnabled", "AudioMirrorSourceId", "HeadphoneVolume", "AudioOutputPath", "Ds5AudioBufferLength",
            "AudioLimiterEnabled", "AudioMirrorEngageMode", "AudioMirrorEngageReleaseMs"], [false, "", 100, "Automatic", 48, true, "Always", 500],
            "Reset All on the device");
        rec(12701, "the card's Reset All, from Master Volume 30, the mirror on with a gone source, Headphone Volume 40, Speaker "
            + "Only, the buffer at 64, the limiter off and the Engage gate at Rumble with 800 ms, puts back 100, off, \"\", "
            + "100, Automatic, 48, on, Always and 500. Read on a fresh connection");
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (heard) heard.stop();
            // The slot's PadViewModel and the device's settings outlive the
            // controller, so a run that stopped part way puts the card back.
            if (padId != null && !out.ok && P()) M.invoke(P(), "ResetSoundOutputAllCommand");
            [picker, path].forEach(function (sel) { if (sel && sel.boxCombo) sel.boxCombo.close(); });
            if (moreWasOpen === false) {
                var m2 = card() && card().querySelector(".more-row");
                if (m2 && m2.classList.contains("expanded")) B.click(m2.querySelector(".fold-head"), "More's head");
            }
            if (focused) await B.focusPage(false);
            var left = S.navItems().map(function (n) { return n.PadIndex; }).filter(function (p) { return made.indexOf(p) >= 0; });
            for (var k = 0; k < left.length; k++) {
                var i2 = left[k];
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: i2 });
                await B.waitFor(function () { return !S.navItemOf(i2); }, 10000, "slot " + (i2 + 1) + "'s delete");
            }
            location.hash = startHash;
            out.notes.push("clean-up: the box lists " + S.navItems().length + " controllers");
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
