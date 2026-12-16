// Checks a Screen Overlay's Choose What It Shows and the dialog it opens
// (Views/ExtrasPage.xaml 2496-2501 and Views/KeyboardScreenDialog.xaml at
// bb59658c8) through the page on a box with one overlay showing the
// lightbar's color and no dialog open.
//
// - Choose What It Shows opens the dialog the box holds as the settings'
//   KeyboardScreenDialog, titled with the overlay's name, the mode's picker
//   holding the focus.
// - Show offers the box's modes. Clock shows its hint and hides the slot's
//   row. Lightbar Color shows the slot's row, whose picker and reset set
//   the slot. The mode's reset puts the lightbar's color back.
// - Save stores Clock, and the overlay's Shows row names it. Escape keeps
//   what was saved. The overlay's Reset All puts the lightbar's color back.
// - Profile Picture shows its hint with no Remove Profile Picture, since
//   the profile has no picture, and Picture shows its hint. Save stores
//   Picture with no picture, since the box decodes none.
//
// It leaves Picture saved, so that the box's saved settings can be checked
// for it after the run. Restore the board's settings after the run.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/ExtrasPage.xaml");
    var DLG = "Views/KeyboardScreenDialog.xaml";
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        choose: "Choose What It Shows\u2026", // 6431
        subtitle: "Pick what it shows. Nothing changes until you save.", // 6093
        show: "Show", // 1603
        slot: "Slot" // 386
    };

    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function str(v) { return typeof v === "string" ? v : ""; }
    function shows(el) { return !!el && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function r() { return M.root(); }
    function e() { var x = r(); return x && x.Live && x.Live.Engine; }
    function settings() { var x = r(); return x && x.Main && x.Main.Settings; }
    function dlg() { var s = settings(), d = s && s.KeyboardScreenDialog; return d && d.$id !== undefined ? d : null; }
    function frame() { return q(".pr-dialog.ks-dialog"); }
    function tile() { return q('#page-extras .ex-tile[data-key="ScreenOverlay"]'); }
    function page() { return q('#page-extras .ex-extra-page[data-key="ScreenOverlay"]'); }
    function overlay() { return (e().ScreenOverlays || [])[0]; }
    function card() { return q(".ex-so-cards > .ex-extra-card", page()); }
    function modes() { return (dlg() && dlg().ModeBoxItems) || []; }
    function modeAt(value) { var i = -1; modes().forEach(function (m, k) { if (m.Value === value) i = k; }); return i; }
    function selects() { return qa("select.ks-select", frame()); }
    async function realClick(el, what) {
        B.reachable(el, what);
        var b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function pickIndex(select, i) {
        select.value = String(i);
        select.dispatchEvent(new Event("change", { bubbles: true }));
        await B.sleep(0);
    }
    async function openDialog() {
        await realClick(q(".ex-so-choose", card()), W.choose);
        await B.waitFor(function () { return dlg() && shows(frame()); }, 8000, "the dialog");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 240000);
        await B.waitFor(function () { return e() && e().$id !== undefined && tile(); }, 20000, "the box's Dashboard and the tile");
        if (dlg()) throw new Error("the run starts with no dialog open");
        await realClick(q(".ex-open", tile()), "the tile's face");
        await B.waitFor(function () { return shows(page()) && card(); }, 5000, "the Screen Overlay's page");
        var o = overlay(), shown0 = str(o.ShowsText);

        // -- Choose --
        B.step("choose");
        var choose = q(".ex-so-choose", card());
        if (!choose || choose.textContent !== W.choose || choose.disabled) throw new Error("Choose What It Shows is missing or rests");
        if (q(".ex-so-shows", card()).textContent !== shown0) throw new Error("Shows does not name the box's ShowsText");
        await openDialog();
        var d = dlg();
        if (q(".pr-dlg-title", frame()).textContent !== str(d.Title) || str(d.Title) === "" || q(".pr-dlg-subtitle", frame()).textContent !== W.subtitle)
            throw new Error("the title or the line under it differs");
        var lightbar = modeAt("Lightbar"), clock = modeAt("Clock");
        if (lightbar < 0 || clock < 0 || d.ModeBoxSelectedIndex !== lightbar) throw new Error("the run starts with the overlay on the lightbar's color");
        var mode = selects()[0];
        if (mode.options.length !== modes().length || mode.selectedIndex !== lightbar) throw new Error("Show does not list the box's modes");
        if (!q(".ks-column", frame()).contains(document.activeElement)) throw new Error("the mode's picker does not hold the focus as the dialog opens");
        var fd = (await B.fresh()).get(settings().$id, "KeyboardScreenDialog");
        if (!fd || (fd.$id !== d.$id && fd.$ref !== d.$id)) throw new Error("a fresh connection reads no open dialog");
        out.records.push({ line: 2496, check: "the Shows row names the overlay's ShowsText, and Choose What It Shows, 12 after it, runs the overlay's ChooseCommand, which opens the box's KeyboardScreenDialog, read on a fresh connection, titled with the overlay's name, the mode's picker holding the focus" });

        // -- Show and the slot --
        B.step("show");
        var slotRow = selects()[1].closest(".setting-row");
        if (!shows(slotRow) || q(".ks-label", slotRow).textContent !== W.slot) throw new Error("the slot's row does not show for the lightbar's color");
        var hintLightbar = str(d.HintTextText);
        await pickIndex(mode, clock);
        await B.waitFor(function () { return d.ModeBoxSelectedIndex === clock && str(d.HintTextText) !== hintLightbar && q(".ks-hint", frame()).textContent === str(d.HintTextText) && !shows(slotRow); },
            8000, "Clock's hint");
        if ((await B.fresh()).get(d.$id, "ModeBoxSelectedIndex") !== clock) throw new Error("a fresh connection reads another mode");
        out.records.push({ line: 71, file: DLG, check: "Show lists the box's modes by name and sets ModeBoxSelectedIndex, read on a fresh connection: Clock shows its hint and hides the slot's row" });
        out.records.push({ line: 76, file: DLG, check: "The hint under Show reads the box's HintTextText for the mode picked" });
        await pickIndex(mode, lightbar);
        await B.waitFor(function () { return d.ModeBoxSelectedIndex === lightbar && shows(slotRow); }, 8000, "the slot's row back");
        var slot = selects()[1];
        if (slot.options.length !== (d.LightbarSlotBoxItems || []).length || slot.selectedIndex !== 0) throw new Error("the slot's picker differs from the box's");
        await pickIndex(slot, 2);
        await B.waitFor(function () { return d.LightbarSlotBoxSelectedIndex === 2; }, 8000, "the slot picked");
        await realClick(q('button[data-setting-label="' + W.slot + '"]', frame()), "the slot's reset");
        await B.waitFor(function () { return d.LightbarSlotBoxSelectedIndex === 0 && slot.selectedIndex === 0; }, 8000, "the slot's reset");
        out.records.push({ line: 100, file: DLG, check: "Slot, shown for the lightbar's color, lists the box's slots and sets LightbarSlotBoxSelectedIndex" });
        out.records.push({ line: 104, file: DLG, check: "The slot's reset sends ResetLightbarSlot_Click, which picks the lowest slot with a color" });
        await pickIndex(mode, clock);
        await B.waitFor(function () { return d.ModeBoxSelectedIndex === clock; }, 8000, "Clock again");
        await realClick(q('button[data-setting-label="' + W.show + '"]', frame()), "the mode's reset");
        await B.waitFor(function () { return d.ModeBoxSelectedIndex === lightbar && mode.selectedIndex === lightbar; }, 8000, "the mode's reset");
        out.records.push({ line: 74, file: DLG, check: "The mode's reset sends ResetMode_Click, which picks the lightbar's color" });

        // -- Save, Escape and Reset All --
        B.step("save");
        await pickIndex(mode, clock);
        await B.waitFor(function () { return d.ModeBoxSelectedIndex === clock; }, 8000, "Clock to save");
        await realClick(qa(".pr-dlg-foot button", frame())[1], "Save");
        await B.waitFor(function () { return !dlg() && !frame(); }, 8000, "Save to close");
        await B.waitFor(function () { return str(overlay().ShowsText) !== shown0 && q(".ex-so-shows", card()).textContent === str(overlay().ShowsText); }, 8000, "Shows to name Clock");
        var shownClock = str(overlay().ShowsText);
        if ((await B.fresh()).get(overlay().$id, "ShowsText") !== shownClock) throw new Error("a fresh connection reads another ShowsText");
        if (document.activeElement !== q(".ex-so-choose", card())) throw new Error("the focus did not go back to Choose");
        out.records.push({ line: 39, file: DLG, check: "Save sends SaveButton_Click, which closes the dialog with the choice, and MainWindow's lines after Show store it: the overlay's ShowsText, read on a fresh connection, names the clock, and the focus goes back to Choose" });
        await openDialog();
        if (dlg().ModeBoxSelectedIndex !== clock) throw new Error("the dialog does not open on the saved mode");
        await pickIndex(selects()[0], lightbar);
        await B.waitFor(function () { return dlg().ModeBoxSelectedIndex === lightbar; }, 8000, "a mode to cancel");
        await B.press(document.activeElement && frame().contains(document.activeElement) ? document.activeElement : q(".pr-dlg-foot button", frame()), "Escape", "the dialog");
        await B.waitFor(function () { return !dlg() && !frame(); }, 8000, "Escape to close");
        await B.sleep(800);
        if (str(overlay().ShowsText) !== shownClock) throw new Error("Escape changed what the overlay shows");
        out.records.push({ line: 37, file: DLG, check: "Escape sends Cancel, which closes the dialog and keeps what was saved: the overlay still shows the clock" });
        var all = qa(".ex-so-actions button", card())[1];
        await realClick(all, "Reset All");
        await B.waitFor(function () { return str(overlay().ShowsText) === shown0 && q(".ex-so-shows", card()).textContent === shown0; }, 8000, "Reset All to put the lightbar's color back");
        out.notes.push("Reset All puts what the overlay shows back, through MainWindow's ResetScreenOverlayChoices");

        // -- Profile Picture and Picture --
        B.step("pictures");
        await openDialog();
        var dd = dlg(), pic = modeAt("Picture"), prof = modeAt("ProfilePicture");
        if (pic < 0 || prof < 0) throw new Error("Show offers no picture modes");
        var hintBefore = str(dd.HintTextText);
        await pickIndex(selects()[0], prof);
        await B.waitFor(function () {
            return dd.ModeBoxSelectedIndex === prof && str(dd.HintTextText) !== hintBefore && dd.ProfilePicturePanelVisible === true &&
                dd.RemoveProfilePictureButtonVisible !== true && !shows(q(".ks-button", frame()));
        }, 8000, "Profile Picture's hint with no Remove");
        var hintProfile = str(dd.HintTextText);
        await pickIndex(selects()[0], pic);
        await B.waitFor(function () { return dd.ModeBoxSelectedIndex === pic && str(dd.HintTextText) !== hintProfile && !shows(selects()[1].closest(".setting-row")); },
            8000, "Picture's hint");
        await realClick(qa(".pr-dlg-foot button", frame())[1], "Save");
        await B.waitFor(function () { return !dlg() && !frame() && str(overlay().ShowsText) !== shown0 && str(overlay().ShowsText) !== shownClock; }, 8000, "Picture saved");
        out.notes.push("left saved: Picture, with no picture");
        out.ok = true;
    } catch (err) {
        out.error = String(err && err.message || err);
        try { if (dlg()) M.invoke(dlg(), "Cancel"); } catch (e2) { }
    }
    return out;
})()
