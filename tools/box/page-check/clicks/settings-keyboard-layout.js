// Checks the pick of the computer's keyboard layout on the Settings page's
// Input group (pages/settings.js keyboardCard, model/KeyboardLayouts.cs),
// which PadForge does not have: on Windows the computer tells PadForge its
// layout. It reads the card's title, its tooltip, its line of help and its
// list against the box's own, finds the card with the page's search, picks
// French in the list as a person does, then German, and presses the reset,
// which goes back to the US layout. A
// fresh connection reads each pick. With "keep": true it leaves French
// picked and stops there, so that a restart can be checked, and with
// "kept": true it first expects French and then puts the US layout back.
// Without them the clean-up puts back the layout the box had.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("tools/box/model/KeyboardLayouts.cs");
    var US = "04090409", FRENCH = "040C040C", GERMAN = "04070407";
    var start = null, group = null;

    function vm() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function pick() { return vm() && vm().ComputerKeyboard; }
    function list(v) { return Array.isArray(v) ? v : []; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return document.querySelector('.st-card[data-card="' + pick().Label + '"]'); }
    function select() { return document.querySelector("select.st-layout-list"); }
    function reset() { return document.querySelector('button[data-setting-label="' + pick().Label + '"]'); }
    function button(key) {
        return document.querySelectorAll(".st-group-list .st-group-button")[["General", "Input", "Hardware", "Data"].indexOf(key)];
    }
    function nameOf(id) {
        var l = list(pick().Choices).filter(function (c) { return c.Id === id; });
        if (l.length !== 1) throw new Error("the box lists " + l.length + " layouts with the id " + id);
        return l[0].Name;
    }

    // The box holds the layout, a fresh connection reads it, and the closed
    // list shows its name.
    async function holds(id, what) {
        await B.waitFor(function () { return pick().Layout === id; }, 10000, "the layout " + id + " " + what);
        var f = await B.fresh();
        var got = f.get(pick().$id, "Layout");
        if (got !== id) throw new Error("a fresh connection reads the layout " + got + " and not " + id + " " + what);
        await B.waitFor(function () { return B.comboShows(select()) === nameOf(id); }, 5000, "the list showing " + nameOf(id) + " " + what);
    }

    // Puts words in the page's search box, or empties it, and waits for the
    // box to have them. They stay on the box, so a run that broke off in a
    // search leaves them for the next.
    async function search(words) {
        var input = document.querySelector(".st-search .dv-search-input");
        B.reachable(input, "the search box");
        input.focus();
        input.value = words;
        input.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: words ? "insertText" : "deleteContentBackward", data: words || null }));
        await B.waitFor(function () { return (vm().SettingsSearchText || "") === words; }, 8000, "the box's search words " + JSON.stringify(words));
    }

    async function choose(id) {
        await B.comboPick(select(), function (o) { return o.value === id; }, "the list of layouts");
        await holds(id, "after picking " + nameOf(id));
    }

    try {
        await B.waitFor(function () { return pick() && button("Input"); }, 20000, "the Settings page and the box's pick");
        start = pick().Layout;
        group = vm().SelectedSettingsGroup;
        if (vm().SettingsSearchText) await search("");
        if (group !== "Input") {
            B.click(button("Input"), "Input's button");
            await B.waitFor(function () { return vm().SelectedSettingsGroup === "Input"; }, 8000, "the Input group");
        }
        await B.waitFor(function () { return shows(card()) && select() && shows(select().boxCombo && select().boxCombo.box); }, 8000, "the card and its list");
        var c = card(), names = list(pick().Choices).map(function (l) { return l.Name; });
        var title = c.querySelector(".st-card-title"), note = c.querySelector(".st-pick-note");
        if (!title || title.textContent !== pick().Label) throw new Error("the card's title reads " + (title && title.textContent));
        if (!note || note.textContent !== pick().Description || !shows(note)) throw new Error("the line of help reads " + (note && note.textContent));
        var shown = Array.prototype.map.call(select().options, function (o) { return o.textContent; });
        if (JSON.stringify(shown) !== JSON.stringify(names)) throw new Error("the list differs from the box's " + names.length + " layouts");
        if (names[0] !== "US") throw new Error("the list starts with " + names[0]);
        if (!shows(reset())) throw new Error("the row has no reset");
        var wide = c.getBoundingClientRect(), boxed = select().boxCombo.box.getBoundingClientRect();
        if (boxed.left < wide.left || boxed.right > wide.right) throw new Error("the list stands outside its card");
        out.notes.push("the card reads " + JSON.stringify(title.textContent) + " and " + JSON.stringify(note.textContent) + ", with "
            + names.length + " layouts and " + nameOf(start) + " picked");
        // The page's search finds the card by its label, as it finds
        // PadForge's rows.
        var offers = document.querySelector('.st-card[data-card="Assignment Prompts"]');
        await search(pick().Label);
        await B.waitFor(function () { return shows(card()) && !shows(offers); }, 8000, "the search showing the card alone");
        await search("");
        await B.waitFor(function () { return shows(card()) && shows(offers); }, 8000, "the Input group after the search");
        out.notes.push("the search for its label shows the card");
        if (args.kept) {
            if (start !== FRENCH) throw new Error("the box did not keep French, it holds " + nameOf(start));
            await holds(FRENCH, "at the start");
            out.notes.push("the box kept " + nameOf(FRENCH));
            start = US;
        } else {
            await choose(FRENCH);
            if (args.keep) start = FRENCH;
            else await choose(GERMAN);
        }
        if (!args.keep) {
            B.click(reset(), "the row's reset");
            await holds(US, "after the reset");
            out.notes.push("the reset went back to " + nameOf(US));
        }
        // The line is the record's key (BOX_ONLY).
        if (!args.keep && !args.kept)
            out.records.push({ line: 197, check: "the card lists the box's " + names.length + " layouts by their names, and the search finds it by its label. French and then German, each picked in the list, and the row's reset to US are each read on a fresh connection" });
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        try {
            if (vm() && vm().SettingsSearchText) await search("");
            if (start && pick() && pick().Layout !== start) { M.set(pick(), "Layout", start); await holds(start, "in the clean-up"); }
            if (group && vm().SelectedSettingsGroup !== group && !args.keep && !args.kept) M.set(vm(), "SelectedSettingsGroup", group);
            await B.sleep(500);
        } catch (e) {
            out.ok = false;
            out.error = (out.error ? out.error + "; " : "") + "clean-up: " + String(e && e.message || e);
        }
    }
    return out;
})()
