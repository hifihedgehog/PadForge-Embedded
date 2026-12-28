// Clicks the Devices page's SDL Mapping card (DevicesPage.xaml 2359-2502,
// ViewModels/SdlMappingCard.cs and Views/SdlMappingDialog.xaml at bb59658c8)
// with a joystick SDL has no mapping for: tools/linux-probe/uinput-joystick.c
// on the board, 1209:0001, four axes, eight buttons and a hat, which rests.
// Run it where the box lists no controller. The run makes one Xbox
// controller with the joystick on it and deletes it at the end.
// - The card reads "A joystick. SDL has no mapping for it.", with Paste,
//   Find and Guess, and no Remove Mine (HasMine, ShowPaste and ShowGuess,
//   228-232). Once the joystick is on a controller, Copy shows too (230).
// - Guess a Layout opens the dialog with the device's name in its title, the
//   row ControllerDatabaseLayout.Guess builds from the counts in its box, the
//   verdict "A guessed layout." with 16 fields, and the line that names the
//   controller whose rows are mapped again. Cancel changes nothing.
// - Apply closes it. The card then says the row is in use, reads the device
//   as a gamepad, and names the row's source as the user's own, and the
//   controller's rows read the guessed layout, on a fresh connection.
// - Copy SDL Mapping puts the device's row on this computer's clipboard with
//   the guess's fields, and the card says Copied.
// - More holds the controller's rows beside SDL's. A row given another button
//   is marked as differing, and Map Again puts the layout's button back and
//   names the controller.
// - Community Database Page opens the community's page in a new tab.
// - Remove Mine gives back the controller's rows from before the guess and
//   reads the joystick raw, since SDL had no mapping to give back
//   (ControllerDatabaseController.Devices.cs, RemoveMineAsync). It stays so
//   until SDL starts again, so a second run needs the box's service
//   restarted first.
// The page's window.open and clipboard are stubbed, so the run opens no tab
// and writes no clipboard. The notes give PadForge's words, counts and the
// stand-in's own fields. Restore the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var PAGE = "Views/DevicesPage.xaml", DLG = "Views/SdlMappingDialog.xaml";
    var out = B.result(PAGE);
    var startHash = location.hash, opened = [], copied = [], asked = null, made = null, vm = null;
    var ownOpen = window.open, ownExec = document.execCommand;
    var Q = String.fromCharCode(0x2019), LQ = String.fromCharCode(0x201C), RQ = String.fromCharCode(0x201D);
    // PadForge's words (Strings.resx at bb59658c8, line by key).
    var W = {
        cancel: "Cancel", // 63
        apply: "Apply", // 4290
        copy: "Copy SDL Mapping", // 6934
        paste: "Paste SDL Mapping" + String.fromCharCode(0x2026), // 6936
        find: "Find a Mapping" + String.fromCharCode(0x2026), // 6938
        guess: "Guess a Layout", // 6940
        removeMine: "Remove Mine", // 6942
        mapAgain: "Map Again", // 6944
        community: "Community Database Page", // 6946
        joystick: "A joystick. SDL has no mapping for it.", // 6922
        raw: "A joystick. PadForge reads it raw, so SDL" + Q + "s mapping is not used.", // 6923
        copied: "Copied.", // 6957
        applied: "In use now. The row is yours and wins for this device.", // 6974
        removed: "Your row is removed. The device reads as it did before it.", // 6972
        guessLead: "A guessed layout.", // 6995
        guessDetail: "16 fields, from the device" + Q + "s axes, buttons and hats. Check it in Test Inputs, then keep it or change it here.", // 7000
        differs: ", differs" // 6954
    };
    // ControllerDatabaseLayout.Guess (314-363) for four axes, eight buttons
    // and one hat.
    var FIELDS = "a:b0,b:b1,x:b2,y:b3,leftshoulder:b4,rightshoulder:b5,lefttrigger:b6,righttrigger:b7,leftx:a0,lefty:a1,rightx:a2,"
        + "righty:a3,dpup:h0.1,dpright:h0.2,dpdown:h0.4,dpleft:h0.8";
    // ControllerDatabaseController.Devices.cs 118.
    var COMMUNITY = "https://github.com/mdqinc/SDL_GameControllerDB#create-new-mappings";

    function check(ok, why) { if (!ok) throw new Error(why); }
    function list(v) { return Array.isArray(v) ? v : []; }
    function text(v) { return typeof v === "string" ? v : v == null ? "" : String(v); }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function card() { return document.querySelector("#page-devices .dv-sdl"); }
    function facts() { return vm && vm.SdlMapping && typeof vm.SdlMapping === "object" ? vm.SdlMapping : null; }
    function button(words) {
        return Array.prototype.filter.call(card().querySelectorAll("button"), function (b) { return b.textContent === words; })[0] || null;
    }
    function buttonsShown() {
        return [W.copy, W.removeMine, W.paste, W.find, W.guess].filter(function (w) { return shown(button(w)); }).join("|");
    }
    function value(at) { return card().querySelectorAll(":scope > .dv-detail > .dv-detail-value")[at]; }
    function result() { var r = card().querySelector(".dv-sdl-result"); return shown(r) ? r.textContent : ""; }
    function dlg() { return vm.SdlMappingDialog && typeof vm.SdlMappingDialog === "object" ? vm.SdlMappingDialog : null; }
    function dlgEl() { return document.querySelector(".sdl-dialog"); }
    function rowElOf(row) {
        var rows = document.querySelectorAll("#page-devices .dv-row");
        for (var i = 0; i < rows.length; i++) if (rows[i].boxRowView && rows[i].boxRowView.row === row) return rows[i];
        return null;
    }
    // Waits until an element has held still for 300 ms, since the cards over
    // this one fill in as the box's facts arrive.
    async function settled(el, what) {
        var last = null, since = 0, until = Date.now() + 5000;
        for (;;) {
            var r = el.getBoundingClientRect(), at = [r.left, r.top, r.width, r.height].join(",");
            if (at !== last) {
                last = at;
                since = Date.now();
            } else if (Date.now() - since >= 300) return;
            check(Date.now() < until, what + " kept moving for 5 s");
            await B.sleep(50);
        }
    }
    // A press and release with the real mouse at the middle of an element.
    async function press(el, what) {
        check(el, "no " + what);
        await settled(el, what);
        B.reachable(el, what);
        var r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    async function pressCard(words) {
        var b = await B.waitFor(function () { var x = button(words); return shown(x) && !x.disabled ? x : null; }, 8000, "the card's " + words);
        await press(b, words);
    }
    function calls(command) { return asked.got.filter(function (g) { return g.command === command; }).length; }
    // The fields of a row in SDL's form, less its ID, its name and its
    // platform, in the order SDL's file sorts none of them.
    function fieldsOf(row) {
        return text(row).split(",").slice(2).filter(function (p) { return p && p.indexOf("platform:") !== 0; }).sort().join(",");
    }
    var GUESSED = FIELDS.split(",").sort().join(",");
    // The controller's rows that read the joystick, by target, from a graph.
    function rowsOf(pad) {
        var got = {};
        list(pad && pad.Mappings).forEach(function (m) {
            if (m && m.SourceDescriptor) got[m.TargetSettingName] = m.SourceDescriptor;
        });
        return got;
    }
    function same(a, b) {
        var ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
        return ka.join("|") === kb.join("|") && ka.every(function (k) { return a[k] === b[k]; });
    }
    async function freshRows(id) {
        var g = await B.fresh();
        return rowsOf(g.obj(id));
    }
    async function openGuess(name) {
        await pressCard(W.guess);
        var d = await B.waitFor(function () { return dlg() && dlgEl() ? dlgEl() : null; }, 10000, "Guess a Layout's dialog");
        var title = d.querySelector(".pr-dlg-title");
        check(title && title.textContent === "Guess a Layout for " + name, "the dialog's title is not the one for a guess");
        return d;
    }
    // Picks another device, or lets the picked one go with Control where the
    // list has no other, and then picks the first again.
    async function pickAgain(row) {
        var other = list(vm.Devices).filter(function (r) { return r && r !== row && rowElOf(r); })[0];
        if (other) {
            await press(rowElOf(other).querySelector(".dv-namecell") || rowElOf(other), "another device's row");
        } else {
            var el = rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), r = el.getBoundingClientRect();
            var x = r.left + r.width / 2, y = r.top + r.height / 2;
            await B.mouse("mouseMoved", x, y, 0, 2);
            await B.mouse("mousePressed", x, y, 1, 2);
            await B.mouse("mouseReleased", x, y, 0, 2);
        }
        await B.waitFor(function () { return vm.SelectedDevice !== row; }, 8000, "the joystick to be let go");
        await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the joystick's row");
        await B.waitFor(function () { return vm.SelectedDevice === row; }, 8000, "the joystick to be picked again");
    }
    function footButton(d, words) {
        return Array.prototype.filter.call(d.querySelectorAll("button"), function (b) { return b.textContent === words && shown(b); })[0] || null;
    }

    try {
        check(B && M && S, "the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 180000);
        window.open = function (url, target, features) {
            opened.push({ url: String(url), features: String(features) });
            return null;
        };
        document.execCommand = function (command) {
            if (String(command).toLowerCase() !== "copy") return ownExec.apply(document, arguments);
            var sel = document.getSelection();
            copied.push(sel && sel.rangeCount ? sel.getRangeAt(0).toString() : "");
            return true;
        };
        if (navigator.clipboard) Object.defineProperty(navigator.clipboard, "writeText", {
            configurable: true,
            value: function (t) { copied.push(String(t)); return Promise.resolve(); }
        });
        await B.waitFor(function () {
            var r = M.root();
            return r && r.Main && Array.isArray(r.Main.NavControllerItems) && r.Devices && Array.isArray(r.Devices.Devices);
        }, 20000, "the graph");
        check(!S.navItems().length, "the box lists " + S.navItems().length + " controllers at the start: run this where it lists none");
        vm = M.root().Devices;
        location.hash = "#/devices";
        var row = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) {
                return r && r.IsOnline === true && r.VendorId === 0x1209 && r.ProductId === 0x0001 && rowElOf(r);
            })[0];
        }, 20000, "the stand-in joystick's row");
        var name = text(row.DeviceName);
        check(name, "the joystick's row has no name");
        asked = B.asks(["Copy", "SdlGuess_Click", "Primary_Click", "Cancel", "MapAgainCommand", "RemoveMineCommand"]);

        // -- The card for a joystick on no controller --
        B.step("the card");
        // A joystick still picked from an earlier page keeps the facts the
        // card read then.
        if (vm.SelectedDevice === row) await pickAgain(row);
        else await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), "the joystick's row");
        await B.waitFor(function () { return vm.SelectedDevice === row && shown(card()) && value(0).textContent === W.joystick; }, 10000,
            "the card for a joystick with no mapping");
        // Each value of the card comes in a message of its own, so a button can follow the words by a frame.
        await B.waitFor(function () { return buttonsShown() === [W.paste, W.find, W.guess].join("|"); }, 5000,
            "Paste, Find and Guess beside a joystick with no controller");

        // -- On a controller --
        B.step("the controller");
        M.invoke(M.root(), "CreateController", { Type: "Xbox", Device: String(row.InstanceGuid) });
        await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        made = S.navItems()[0].PadIndex;
        var pad = await B.waitFor(function () { return S.padOf(made); }, 10000, "the controller's view model");
        // The card names the device's controllers when a device is picked
        // (SdlMappingCard.cs, OnDevicesChanged), and hears no assignment.
        await B.sleep(800);
        await pickAgain(row);
        var choice = await B.waitFor(function () { var c = facts(); return c && list(c.Controllers)[0]; }, 15000, "the card to name the controller");
        var slot = text(choice.Name);
        await B.waitFor(function () { return buttonsShown() === [W.copy, W.paste, W.find, W.guess].join("|"); }, 5000, "Copy to join the buttons");
        await B.sleep(800);
        var before = await freshRows(pad.$id);
        out.notes.push("on " + slot + " before the guess, " + Object.keys(before).length + " of its rows read the joystick");

        // -- Guess a Layout, let go and then taken --
        B.step("Guess a Layout");
        var d = await openGuess(name);
        var o = dlg(), box = d.querySelector(".sdl-rowbox"), lead = d.querySelector(".sdl-lead"), verdict = d.querySelector(".sdl-verdict");
        var guessed = text(box.value);
        check(fieldsOf(guessed) === GUESSED, "the guessed row's fields are " + fieldsOf(guessed));
        check(guessed === text(o.RowBoxText), "the row box differs from the box's");
        check(lead.textContent === W.guessLead && verdict.textContent === W.guessLead + " " + W.guessDetail,
            "the verdict reads " + verdict.textContent);
        check(o.ChangeLineVisible === true && text(o.ChangeLineText) === "This changes how " + name + " is read. Its rows in " + slot
            + " are mapped again from the new layout.", "the line on what changes is not PadForge's");
        check(d.textContent.indexOf(text(o.ChangeLineText)) >= 0 && d.textContent.indexOf(text(o.NoteLineText)) >= 0,
            "the dialog does not show its two lines");
        await press(footButton(d, W.cancel), W.cancel);
        await B.waitFor(function () { return !dlg() && !dlgEl(); }, 8000, "the dialog to close");
        check(!result() && value(0).textContent === W.joystick, "Cancel changed the card");
        check(same(await freshRows(pad.$id), before), "Cancel changed the controller's rows");
        d = await openGuess(name);
        await press(footButton(d, W.apply), W.apply);
        await B.waitFor(function () { return !dlg() && !dlgEl(); }, 8000, "the dialog to close");
        await B.waitFor(function () { return result() === W.applied; }, 15000, "the card to say the row is in use, and it says " + result());
        await B.waitFor(function () { return /^A gamepad, /.test(value(0).textContent); }, 10000, "the card to read the device as a gamepad");
        check(value(0).textContent === "A gamepad, " + LQ + name + RQ, "the card reads the device as " + value(0).textContent);
        check(/^Yours, added /.test(value(1).textContent) && value(1).classList.contains("yours"), "the row's source is not the user's own");
        await B.waitFor(function () { return buttonsShown() === [W.copy, W.removeMine, W.find].join("|"); }, 5000,
            "Copy, Remove Mine and Find with the user's own row");
        await B.sleep(800);
        var after = await freshRows(pad.$id);
        check(after.ButtonA && after.LeftThumbAxisX && after.DPadUp, "the controller's rows do not read the guessed layout");
        out.notes.push("the guess's 16 fields are in use, and " + Object.keys(after).length + " rows of " + slot + " read the joystick, A from "
            + after.ButtonA + " and the left stick from " + after.LeftThumbAxisX);
        out.records.push({ line: 2416, file: PAGE, check: "Guess a Layout sends SdlGuess_Click for a joystick SDL has no mapping for, and the "
            + "box's SdlMappingDialog opens in Guess with the row built from its axes, buttons and hat. Cancel changes nothing. Apply sends "
            + "Primary_Click, the card says the row is in use and is the user's own, and the controller's rows read the new layout, read on a "
            + "fresh connection" });
        out.records.push({ line: 77, file: DLG, check: "in Guess the verdict reads PadForge's words for a guessed layout with its 16 fields, and "
            + "the line under it names the controller whose rows are mapped again" });

        // -- Copy --
        B.step("Copy SDL Mapping");
        await pressCard(W.copy);
        await B.waitFor(function () { return result() === W.copied; }, 8000, "the card to say Copied, and it says " + result());
        await B.waitFor(function () { return copied.length === 1; }, 4000, "the copy on this computer's clipboard");
        check(fieldsOf(copied[0]) === GUESSED && copied[0].split(",")[1] === guessed.split(",")[1] && copied[0].split(",")[0] === guessed.split(",")[0],
            "the copy differs from the guessed row");
        check(calls("Copy") === 1, "Copy went to the box " + calls("Copy") + " times");
        out.records.push({ line: 2397, file: PAGE, check: "Copy SDL Mapping sends Copy once, the card says Copied, and the page puts the device's "
            + "row on this computer's clipboard, with the device's ID, its name and the 16 fields SDL reads it by" });

        // -- More: the places, and Map Again --
        B.step("More");
        var more = card().querySelector(".more-row");
        check(shown(more), "More is not shown");
        if (!more.classList.contains("expanded")) {
            await press(more.querySelector(".fold-head"), "More");
            await B.waitFor(function () { return more.classList.contains("expanded"); }, 3000, "More to open");
        }
        function places() { return Array.prototype.slice.call(card().querySelectorAll(".dv-sdl-place")); }
        function marked() { return places().filter(function (p) { return p.lastElementChild.classList.contains("differs"); }); }
        await B.waitFor(function () { return places().length > 0; }, 8000, "the places");
        check(places().length === list(facts().Places).length, "the page draws " + places().length + " places and the box holds " + list(facts().Places).length);
        check(!marked().length, marked().length + " places differ right after the guess");
        var head = card().querySelector(".dv-sdl-places-head");
        check(head.children[0].textContent === slot + " row" && head.children[1].textContent === "Its input now"
            && head.children[2].textContent === "SDL" + Q + "s row says", "the places' head is not PadForge's");
        var theRow = card().querySelector(".dv-sdl-morestack > .dv-detail-value");
        check(shown(theRow) && fieldsOf(theRow.textContent) === GUESSED, "the row under the places is not the one in use");
        // A given the Y button, as a pick in Mappings writes it.
        var a = list(S.padOf(made).Mappings).filter(function (m) { return m && m.TargetSettingName === "ButtonA"; })[0];
        check(a, "no row for A");
        M.set(a, "SourceDescriptor", after.ButtonY);
        await B.waitFor(function () { return a.SourceDescriptor === after.ButtonY; }, 8000, "A to take Y's button");
        await pickAgain(row);
        await B.waitFor(function () { return vm.SelectedDevice === row && shown(card()) && marked().length > 0; }, 10000, "a place that differs");
        check(marked().length === 1 && marked()[0].lastElementChild.textContent.slice(-W.differs.length) === W.differs,
            marked().length + " places are marked, the first reading " + (marked()[0] ? marked()[0].lastElementChild.textContent : ""));
        out.notes.push(places().length + " places, and the one given another button reads " + marked()[0].lastElementChild.textContent);
        out.records.push({ line: 2430, file: PAGE, check: "More holds the picked controller's rows with their inputs beside what SDL's row says, "
            + "none marked right after the guess, and a row given another button reads as differing in the wait color once the device is picked "
            + "again" });
        await pressCard(W.mapAgain);
        await B.waitFor(function () { return result() === "Mapped again from SDL" + Q + "s layout: " + slot + "."; }, 8000,
            "the card to say the rows are mapped again, and it says " + result());
        await B.waitFor(function () { return places().length > 0 && !marked().length; }, 8000, "no place to differ");
        check(same(await freshRows(pad.$id), after), "Map Again left the controller's rows other than the layout's");
        check(calls("MapAgainCommand") === 1, "Map Again went to the box " + calls("MapAgainCommand") + " times");
        out.records.push({ line: 2489, file: PAGE, check: "Map Again sends MapAgainCommand once, the card names the controller, and its rows read "
            + "SDL's layout again, read on a fresh connection" });
        await pressCard(W.community);
        await B.waitFor(function () { return opened.length === 1; }, 4000, "the community's page");
        check(opened[0].url === COMMUNITY && /noopener/.test(opened[0].features), "the community's page opens another address");
        out.records.push({ line: 2495, file: PAGE, check: "Community Database Page opens PadForge's address for it in a new tab with no opener" });

        // -- Remove Mine --
        B.step("Remove Mine");
        await pressCard(W.removeMine);
        await B.waitFor(function () { return result() === W.removed; }, 10000, "the card to say the row is removed, and it says " + result());
        await B.waitFor(function () { return value(0).textContent === W.raw; }, 10000, "the card to read a joystick again, and it reads "
            + value(0).textContent);
        check(buttonsShown() === [W.copy, W.paste, W.find].join("|"), "the buttons after Remove Mine are " + buttonsShown());
        await B.sleep(800);
        var back = await freshRows(pad.$id);
        check(same(back, before), "the controller has " + Object.keys(back).length + " rows after Remove Mine, and had " + Object.keys(before).length);
        check(calls("RemoveMineCommand") === 1, "Remove Mine went to the box " + calls("RemoveMineCommand") + " times");
        out.records.push({ line: 2402, file: PAGE, check: "Remove Mine sends RemoveMineCommand once, the card says so and reads the device raw, as "
            + "PadForge does until SDL starts again, and the controller's rows are the ones from before the guess, read on a fresh connection" });
        out.ok = true;
    } catch (e) {
        out.ok = false;
        out.error = String(e && e.message || e);
    } finally {
        window.open = ownOpen;
        document.execCommand = ownExec;
        try {
            if (asked) asked.stop();
            if (vm && dlg()) {
                M.invoke(dlg(), "Cancel");
                await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close in the clean-up");
            }
            var mine = facts();
            if (mine && mine.HasMine === true) {
                M.invoke(mine, "RemoveMineCommand");
                await B.waitFor(function () { return facts().HasMine !== true; }, 8000, "the user's row to go in the clean-up");
            }
            if (made !== null && S.navItemOf(made)) {
                M.invoke(M.root(), "DeleteSlotDeferred", { PadIndex: made });
                await B.waitFor(function () { return !S.navItemOf(made); }, 10000, "the controller's delete");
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
