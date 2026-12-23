// Checks the switch for the box's own display on the Settings page's Hardware
// group (pages/settings.js displayCard, model/screen/ScreenSwitch.cs), which
// PadForge does not have. It reads the card's title and its line of help against
// the box's words, finds the card with the page's search, turns the switch off
// and on as a person does, and presses the reset, which goes back to the box's
// own choice. A fresh connection reads each state. The box closes and opens its
// display meanwhile, and the clean-up puts back what it had.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("tools/box/model/screen/ScreenSwitch.cs");
    var start = null, group = null;

    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function own() { return vm() && vm().BoxDisplay; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return document.querySelector('.st-card[data-card="' + own().Label + '"]'); }
    function box() { return card().querySelector('input[type="checkbox"]'); }
    function reset() { return card().querySelector('button[data-setting-label="' + own().Label + '"]'); }
    function button(key) {
        return document.querySelectorAll(".st-group-list .st-group-button")[["General", "Input", "Hardware", "Data"].indexOf(key)];
    }

    // The box is as asked, a fresh connection reads it, and the switch shows it.
    async function holds(on, what) {
        await B.waitFor(function () { return own().On === on && box().checked === on; }, 10000, "the display " + (on ? "on " : "off ") + what);
        await B.sleep(700);
        var f = await B.fresh();
        var got = f.get(own().$id, "On");
        if (got !== on || own().On !== on || box().checked !== on) throw new Error("a fresh connection reads " + got + " " + what + ", and the switch shows " + box().checked);
    }

    async function search(words) {
        var input = document.querySelector(".st-search .dv-search-input");
        B.reachable(input, "the search box");
        input.focus();
        input.value = words;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: words ? "insertText" : "deleteContentBackward", data: words || null }));
        await B.waitFor(function () { return (vm().SettingsSearchText || "") === words; }, 8000, "the box's search words " + JSON.stringify(words));
    }

    try {
        await B.waitFor(function () { return own() && button("Hardware"); }, 20000, "the Settings page and the box's switch");
        start = own().On;
        group = vm().SelectedSettingsGroup;
        if (vm().SettingsSearchText) await search("");
        if (group !== "Hardware") {
            B.click(button("Hardware"), "Hardware's button");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "Hardware"; }, 8000, "the Hardware group");
        }
        await B.waitFor(function () { return shows(card()) && shows(reset()); }, 8000, "the card");
        var title = card().querySelector(".st-card-title"), note = card().querySelector(".st-pick-note");
        if (!title || title.textContent !== own().Label) throw new Error("the card's title reads " + (title && title.textContent));
        if (!note || note.textContent !== own().Description || !shows(note)) throw new Error("the line of help reads " + (note && note.textContent));
        out.notes.push("the card reads " + JSON.stringify(title.textContent) + " and " + JSON.stringify(note.textContent) + ", and is " + (start ? "on" : "off"));
        await search(own().Label);
        await B.waitFor(function () { return shows(card()) && !shows(document.querySelector('.st-card[data-card="Hardware Support"]')); }, 8000, "the search showing the card alone");
        await search("");
        await B.waitFor(function () { return shows(card()); }, 8000, "the group after the search");
        for (var i = 0; i < 2; i++) {
            var to = !own().On;
            B.click(box().closest("label") || box(), "the switch");
            await holds(to, "after the switch");
        }
        out.notes.push("the switch goes " + (start ? "off and on" : "on and off"));
        B.click(reset(), "the row's reset");
        await holds(own().On, "after the reset");
        out.notes.push("the box's own choice is " + (own().On ? "on" : "off"));
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (vm() && vm().SettingsSearchText) await search("");
            if (start !== null && own() && own().On !== start) { M.set(own(), "On", start); await holds(start, "in the clean-up"); }
            if (group && vm().SelectedSettingsGroup !== group) M.set(vm(), "SelectedSettingsGroup", group);
            await B.sleep(300);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + ", " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
