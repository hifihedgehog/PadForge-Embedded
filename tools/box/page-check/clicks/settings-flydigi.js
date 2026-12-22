// Checks the Settings page's Flydigi Enhanced Protocol row
// (Views/SettingsPage.xaml 1138-1148, pages/settings.js) on a box: the first
// row of the Hardware Support card, before Read Bliss-Box Adapters.
//
// The first part only reads the row against the box's Settings view model:
// its label, its switch with PadForge's tooltip, its reset, and that it has
// no status line. With "writes": true in --set the run turns the switch
// off, puts it back with the row's reset, turns it off again and puts it
// back with the card's Reset All, reading FlydigiEnhancedProtocol on a
// fresh connection after each. PadForge writes one line to its log for
// each change, FLYDIGI hint and the value SDL took (InputManager.cs 1673),
// which the box prints to its journal. The run cannot read the journal, so
// the one who runs it reads those four lines there. The clean-up puts back
// the card's settings and the group the box held at the start, and reads
// them on a fresh connection. The notes give values and PadForge's words
// only.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/SettingsPage.xaml");

    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        Hardware: "Hardware Support",                                      // 1155
        BlissBox: "Read Bliss-Box Adapters",                               // 1033
        Flydigi: "Flydigi Enhanced Protocol",                              // 5722
        FlydigiTip: "Enables extra buttons and motion sensors on supported Flydigi controllers." // 5723
    };
    // The card's settings in the card's order (SettingResetCommands.cs 33),
    // put back in the clean-up.
    var KEPT = ["FlydigiEnhancedProtocol", "GKeysEnabled", "AnalogKeyboardsEnabled", "BlissBoxEnabled",
        "HandheldButtonsEnabled", "KeyboardScreensEnabled", "NovintFalconEnabled"];
    // The group buttons in their order, Drivers left out (pages/settings.js).
    var GROUPS = ["General", "Input", "Hardware", "Data"];

    var start = null, g0 = null, ownSet = null;

    function text(v) { return typeof v === "string" ? JSON.stringify(v) : String(v); }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function panel(key) { return qa(".st-groups > section.st-group")[GROUPS.indexOf(key)]; }
    function button(key) { return qa(".st-group-list .st-group-button")[GROUPS.indexOf(key)]; }
    function card() { return q('.st-card[data-card="' + W.Hardware + '"]'); }
    function switchOf(words) { var i = q('input[type="checkbox"][aria-label="' + words + '"]'); return i && i.closest("label"); }
    function item(words) { var s = switchOf(words); return s && s.closest(".st-item"); }
    function resetOf() { return q('button[data-setting-label="' + W.Flydigi + '"]'); }
    function resetAll() { var c = card(); return c && q(".st-card-head .reset-all", c); }

    // The box's value of the setting after a write: the page's model first,
    // then a fresh connection.
    async function boxReads(prop, want, what) {
        await B.waitFor(function () { return vm()[prop] === want; }, 8000, prop + " " + text(want) + " on the page's model " + what);
        var f = await B.fresh();
        var got = f.get(vm().$id, prop);
        if (got !== want) throw new Error("a fresh connection reads " + prop + " " + text(got) + ", not " + text(want) + ", " + what);
        return f;
    }

    async function switchOff() {
        B.step("the switch off");
        if (vm().FlydigiEnhancedProtocol !== true) throw new Error("FlydigiEnhancedProtocol is not on before the switch");
        B.click(switchOf(W.Flydigi), W.Flydigi + "'s switch");
        await boxReads("FlydigiEnhancedProtocol", false, "after the switch");
        if (q("input", switchOf(W.Flydigi)).checked !== false) throw new Error("the switch still shows on");
    }

    try {
        B.deadline(80000);
        location.hash = "#/settings";
        var s = await B.waitFor(function () { return vm(); }, 20000, "Main.Settings");
        await B.waitFor(function () { return card(); }, 8000, "the Hardware Support card");
        if (typeof s.FlydigiEnhancedProtocol !== "boolean") throw new Error("FlydigiEnhancedProtocol is not a bool on the box");
        g0 = s.SelectedSettingsGroup;
        if (s.SettingsSearchText) throw new Error("the box holds search words, so a row may be filtered out");

        // -- The row, read only --
        var c = card(), it = item(W.Flydigi), bliss = item(W.BlissBox);
        if (!it) throw new Error("the card has no Flydigi Enhanced Protocol row");
        var items = qa(".st-item", c);
        if (items[0] !== it) throw new Error("the row is not the card's first");
        if (!bliss || items.indexOf(bliss) < 1) throw new Error("Read Bliss-Box Adapters does not come after the row");
        var label = q(".st-label", it);
        if (!label || label.textContent !== W.Flydigi) throw new Error("the row's label is not " + W.Flydigi);
        if (switchOf(W.Flydigi).title !== W.FlydigiTip) throw new Error("the switch has not PadForge's tooltip");
        if (q("input", switchOf(W.Flydigi)).checked !== s.FlydigiEnhancedProtocol) throw new Error("the switch does not show FlydigiEnhancedProtocol");
        if (!resetOf() || !it.contains(resetOf())) throw new Error("the row has no reset");
        if (q(".st-row-status", it)) throw new Error("the row has a status line, which PadForge's has not");
        out.notes.push("read only: the row is the card's first, before Read Bliss-Box Adapters, and its label, switch, tooltip and reset match "
            + "the box, with FlydigiEnhancedProtocol " + s.FlydigiEnhancedProtocol + ", the Hardware panel is " + (panel("Hardware").hidden ? "hidden" : "shown"));

        if (args.writes) {
            start = {};
            KEPT.forEach(function (k) { start[k] = s[k]; });
            ownSet = M.set;
            if (s.FlydigiEnhancedProtocol !== true) throw new Error("the switch is off at the start, and the run starts it on");
            if (panel("Hardware").hidden) {
                B.click(button("Hardware"), "Hardware's button");
                await boxReads("SelectedSettingsGroup", "Hardware", "after Hardware's button");
            }
            if (!shows(switchOf(W.Flydigi))) throw new Error("the switch does not show under the Hardware group");

            await switchOff();
            B.step("the row's reset");
            B.click(resetOf(), W.Flydigi + "'s reset");
            await boxReads("FlydigiEnhancedProtocol", true, "after the row's reset");
            if (q("input", switchOf(W.Flydigi)).checked !== true) throw new Error("the switch does not show on after the row's reset");

            await switchOff();
            B.step("Reset All");
            B.click(resetAll(), "Hardware Support's Reset All");
            var fr = await boxReads("FlydigiEnhancedProtocol", true, "after Reset All");
            var off = KEPT.filter(function (k) { return k !== "FlydigiEnhancedProtocol" && fr.get(vm().$id, k) !== false; });
            if (off.length) throw new Error("after Reset All these do not read their defaults: " + off.join(", "));
            if (q("input", switchOf(W.Flydigi)).checked !== true) throw new Error("the switch does not show on after Reset All");
            out.records.push({ line: 1139, check: "Flydigi Enhanced Protocol's switch sets FlydigiEnhancedProtocol true to false, the row's reset "
                + "puts it back to true, and with it off again the card's Reset All puts it back to true, each read on a fresh connection and "
                + "shown by the switch" });
        }
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (start && vm()) {
                var put = [];
                KEPT.forEach(function (k) {
                    if (vm()[k] !== start[k] && start[k] !== undefined) { put.push(k); ownSet.call(M, vm(), k, start[k]); }
                });
                if (typeof g0 === "string" && g0 && vm().SelectedSettingsGroup !== g0) { put.push("SelectedSettingsGroup"); ownSet.call(M, vm(), "SelectedSettingsGroup", g0); }
                await B.sleep(1500);
                var f3 = await B.fresh(), id = vm().$id, left = [];
                KEPT.forEach(function (k) { if (f3.get(id, k) !== start[k]) left.push(k); });
                if (g0 && f3.get(id, "SelectedSettingsGroup") !== g0) left.push("SelectedSettingsGroup");
                out.notes.push("clean-up: put back " + (put.length ? put.join(", ") : "nothing") + ". A fresh connection reads "
                    + (left.length ? "these still changed: " + left.join(", ") : "every start value"));
                if (left.length) throw new Error("the clean-up left " + left.join(", ") + " changed");
            }
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
