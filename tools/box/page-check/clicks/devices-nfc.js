// Clicks the Devices page's Register / Manage NFC Tags (pages/devices.js, the
// Settings card's device tools, DevicesPage.xaml 2775-2777) and its dialog
// (pages/devices-record.js) on a box whose smart card service has a virtual
// reader, Debian's vsmartcard-vpcd, on which a stand-in tag lies for 1.2 s
// out of every 9.2 s (tools/linux-probe/nfc-card.py):
//     python3 nfc-card.py 04A1B2C3D4E580 1200 25 8000
// Each step that a tag must not cut short starts right after the tag was
// read. The run checks:
// - Another row's card shows no Register / Manage NFC Tags. The reader's row
//   shows it, and its Test card shows Any NFC Tag, which lights as the tag
//   is read and goes dark again.
// - Its click sends RegisterNfcTag_Click, the box holds the dialog as the
//   Devices view model's RegisterNfcTagDialog, and the page shows it 560
//   wide with PadForge's title, the line under it, the line on what it waits
//   for, the flame in the wait color, no number, the Name box with the focus
//   and PadForge's placeholder, Register off, no list, and Close alone in
//   the foot.
// - A tag read shows its number, PadForge's words and the ember flame, and
//   turns Register on.
// - Register names the tag: the line reads PadForge's words with the name,
//   the number goes, the flame waits again, Register is off, the Name box is
//   empty, and the list shows the tag's name and number under Registered.
// - The tag read again lights its own row on the Test card with Any NFC Tag.
//   A name typed and Enter in the Name box names it anew in the same row.
// - While the dialog is open the box refuses a set outside it.
// - Remove takes the tag off the list, the box and the Test card, and the
//   Name box has the focus.
// - Close closes the dialog, and the focus goes back to the button. Opened
//   again, Escape closes it.
// Each step reads the box's values on a fresh connection too. The run needs a
// box with no tag registered, and leaves none. Copy the box's settings before
// the run and restore them after. Give box-click.py --limit 180.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var args = window.__boxClick || {};
    var out = B.result("Views/DevicesPage.xaml");
    var DLG = "Views/RegisterNfcTagDialog.xaml";
    var UID = "04A1B2C3D4E580", READER = "Virtual PCD 00 00", FIRST = "PadForge tag one", SECOND = "PadForge tag two";
    var OPENQ = String.fromCharCode(0x201C), CLOSEQ = String.fromCharCode(0x201D);

    // PadForge's words (Resources/Strings/Strings.resx at bb59658c8, by
    // line): 4674-4684, Remove 66, NFC Reader 1542 and Any NFC Tag 3527.
    var TOOL = "Register / Manage NFC Tags", TITLE = "NFC Tags";
    var INTRO = "Tap a tag on the reader and name it. It becomes a button you can map.";
    var WAIT = "Tap a tag on the reader.", LABEL = "Name", HINT = "Name this tag", REGISTER = "Register", HEAD = "Registered";
    var READ = "Tag captured. Enter a name and click Register. Tap another tag to replace it.";
    var DONE = "Registered " + OPENQ + "{0}." + CLOSEQ + " Tap another tag to add more.";
    var REMOVE = "Remove", CLOSE = "Close", ANY = "Any NFC Tag";
    var startHash = location.hash, picked0 = null;

    function list(v) { return Array.isArray(v) ? v : []; }
    function shown(el) { return !!el && !el.hidden && !el.closest("[hidden]") && el.getClientRects().length > 0; }
    function q(sel, root) { return (root || document).querySelector(sel); }
    function qa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function known(o) { return o && typeof o === "object" && o.$id !== undefined ? o : null; }
    function check(ok, what) { if (!ok) throw new Error(what); }
    function words(root, sel) { var t = q(sel, root); return t ? t.textContent : null; }
    function devices() { var r = M.root(); return r ? known(r.Devices) : null; }
    function engine() { var r = M.root(), l = r ? known(r.Live) : null; return l ? known(l.Engine) : null; }
    function dlg() { var d = devices(); return d ? known(d.RegisterNfcTagDialog) : null; }
    function dialogEl() { var d = q(".pr-dialog.rd-dialog"); return shown(d) ? d : null; }
    function nameBox() { return q(".rd-name-row input", dialogEl()); }
    function register() { return q(".rd-register", dialogEl()); }
    function lit() { var f = q(".rd-flame svg", dialogEl()); return f ? f.outerHTML : null; }
    function rows() { return qa(".rd-row", dialogEl()).filter(shown); }
    function rowElOf(row) {
        return qa("#page-devices .dv-row").filter(function (r) { return r.boxRowView && r.boxRowView.row === row; })[0] || null;
    }
    function tool() {
        return qa("#page-devices .dv-settings .dv-tools .dv-device-button").filter(function (b) { return shown(b) && b.textContent === TOOL; })[0] || null;
    }
    async function press(el, what) {
        B.reachable(el, what);
        var r = null, still = 0;
        await B.waitFor(function () {
            var now = el.getBoundingClientRect();
            still = r && now.left === r.left && now.top === r.top && now.width === r.width ? still + 1 : 0;
            r = now;
            return still >= 3;
        }, 5000, what + " to hold still");
        var x = r.left + r.width / 2, y = r.top + r.height / 2;
        await B.mouse("mouseMoved", x, y, 0);
        await B.mouse("mousePressed", x, y, 1);
        await B.mouse("mouseReleased", x, y, 0);
    }
    // What act does, heard as the one call NAME it sends to the dialog.
    async function heardOnce(name, what, act) {
        var d = dlg(), heard = B.asks([name]);
        try {
            await act();
            await B.waitFor(function () { return heard.got.length > 0; }, 4000, what + "'s call");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === d.$id, what + " sent " + heard.got.length + " calls");
        return heard.got[0];
    }

    // The Test card's rows of the reader's tags, as the page draws them and
    // as the box sends them.
    function drawn(vm) {
        var els = qa("#page-devices .dv-namedrow").filter(shown);
        return els.length === list(vm.NfcTags).length
            && list(vm.NfcTags).every(function (t, i) {
                return words(els[i], ".dv-namedname") === t.Name && words(els[i], ".dv-nameduid") === t.Uid
                    && els[i].classList.contains("lit") === (t.IsActive === true);
            });
    }
    function tag(vm, name) { return list(vm.NfcTags).filter(function (t) { return t && t.Name === name; })[0] || null; }
    async function pick(vm, row, what) {
        if (vm.SelectedDevice === row && vm.PickedCount === 1) return;
        await press(rowElOf(row).querySelector(".dv-namecell") || rowElOf(row), what);
        await B.waitFor(function () { return vm.SelectedDevice === row && vm.PickedCount === 1; }, 8000, what + "'s pick");
    }
    // The tag read just now: Any NFC Tag dark, then lit.
    async function tapped(vm, what) {
        await B.waitFor(function () { var t = tag(vm, ANY); return t && t.IsActive !== true; }, 12000, "Any NFC Tag to go dark before " + what);
        await B.waitFor(function () { var t = tag(vm, ANY); return t && t.IsActive === true && drawn(vm); }, 14000, "the tag to be read for " + what);
    }
    async function open(vm) {
        var b = await B.waitFor(tool, 8000, TOOL);
        var heard = B.asks(["RegisterNfcTag_Click"]);
        try {
            await press(b, TOOL);
            await B.waitFor(function () { return dlg() && dialogEl(); }, 8000, "the NFC Tags dialog");
        } finally {
            heard.stop();
        }
        check(heard.got.length === 1 && heard.got[0].id === vm.$id, TOOL + " sent " + heard.got.length + " calls");
        return dialogEl();
    }
    // The dialog as the box holds it and the page draws it.
    async function reads(want, what) {
        await B.waitFor(function () {
            var d = dlg(), el = dialogEl();
            return d && el && d.StatusTextText === want.status && words(el, ".rd-status") === want.status
                && d.UidTextText === want.uid && words(el, ".rd-figure") === want.uid
                && d.FlameBrush === (want.uid ? "EmberBrush" : "WaitBrush")
                && d.RegisterBtnIsEnabled === !!want.uid && register().disabled === !want.uid;
        }, 14000, what).catch(function (e) {
            var d = dlg();
            throw new Error(e.message + ", with Register " + (d && d.RegisterBtnIsEnabled ? "on" : "off") + " and "
                + (d && d.UidTextText ? "a number" : "no number"));
        });
        var fr = await B.fresh(), d = dlg();
        check(fr.get(d.$id, "UidTextText") === want.uid && fr.get(d.$id, "FlameBrush") === (want.uid ? "EmberBrush" : "WaitBrush")
            && fr.get(d.$id, "StatusTextText") === want.status, what + " differs on a fresh connection");
    }
    // The registered tags as NAMES, on the page and on the box.
    async function lists(vm, names, what) {
        await B.waitFor(function () {
            var d = dlg(), r = rows(), block = q(".rd-block", dialogEl());
            return d && d.TagsBlockVisible === names.length > 0 && shown(block) === names.length > 0
                && r.length === names.length && list(d.TagListItems).length === names.length
                && names.every(function (n, i) {
                    return list(d.TagListItems)[i].Name === n && list(d.TagListItems)[i].Uid === UID
                        && words(r[i], ".rd-row-name") === n && words(r[i], ".rd-row-note") === UID && words(r[i], "button") === REMOVE;
                })
                && list(vm.NfcTags).map(function (t) { return t.Name; }).join("|") === [ANY].concat(names).join("|") && drawn(vm);
        }, 8000, what);
        var fr = await B.fresh();
        var kept = list(fr.get(dlg().$id, "TagListItems")).map(function (t) { return t && t.$ref !== undefined ? fr.obj(t.$ref) : t; });
        check(kept.length === names.length && names.every(function (n, i) { return kept[i].Name === n && kept[i].Uid === UID; }),
            what + " differs on a fresh connection");
    }

    try {
        if (!B || !M) throw new Error("the kit or the page's model is missing");
        B.deadline(args.limitMs || 180000);
        await B.waitFor(function () { var d = devices(); return d && Array.isArray(d.Devices); }, 20000, "the graph");
        check(!dlg(), "the run starts with NFC Tags open");
        location.hash = "#/devices";
        var vm = devices();
        picked0 = vm.SelectedDevice || null;
        var reader = await B.waitFor(function () {
            return list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.DeviceName === READER && rowElOf(r); })[0];
        }, 20000, "the reader's row");
        check(reader.DeviceTypeKey === "Nfc" && reader.ShowRegisterNfcTag === true, "the reader's row is not an NFC reader's");

        // -- The button and the Test card --
        B.step("the button");
        var other = list(vm.Devices).filter(function (r) { return r && r.IsOnline === true && r.ShowRegisterNfcTag !== true && rowElOf(r); })[0];
        if (other) {
            await pick(vm, other, "another row");
            await B.sleep(500);
            check(!tool(), TOOL + " shows on a row that reads no tags");
        } else {
            out.notes.push("no other online row to compare with");
        }
        await pick(vm, reader, "the reader's row");
        var b = await B.waitFor(function () { return vm.ShowDeviceTools === true && tool(); }, 10000, TOOL);
        check(!b.title, TOOL + " carries a tooltip PadForge's button has not");
        check(list(vm.NfcTags).length === 1, "the box holds a registered tag, and the run needs one with none");
        await tapped(vm, "the Test card");
        await B.waitFor(function () { return tag(vm, ANY).IsActive !== true && drawn(vm); }, 5000, "Any NFC Tag to go dark after the tag");
        out.records.push({ line: 2775, check: "Register / Manage NFC Tags shows on an NFC reader's row while the row's ShowRegisterNfcTag and the view "
            + "model's ShowDeviceTools hold" + (other ? ", and not on another row" : "") + ". Its click sends RegisterNfcTag_Click, the box holds the "
            + "dialog as the Devices view model's RegisterNfcTagDialog, and the page shows it. The reader is Debian's virtual one with a stand-in tag" });
        out.records.push({ line: 1708, check: "an NFC reader's Test card shows Any NFC Tag, which lights when a tag is read and goes dark again, and a "
            + "row for each registered tag with its name and number, which lights with it when that tag is read. The reader is Debian's virtual "
            + "one with a stand-in tag" });

        // -- The dialog as it opens --
        B.step("open");
        await tapped(vm, "the dialog");
        var el = await open(vm), d = dlg();
        await reads({ status: WAIT, uid: "" }, "the dialog waiting for a tag");
        var waitFlame = lit();
        check(Math.abs(el.getBoundingClientRect().width - 560) < 0.5, "the dialog is " + el.getBoundingClientRect().width + " wide, not 560");
        check(d.Title === TITLE && words(el, ".pr-dlg-title") === TITLE, "the dialog is not titled " + TITLE);
        check(words(el, ".pr-dlg-subtitle") === INTRO, "the line under the title is not PadForge's");
        check(q(".rd-status", el).getAttribute("aria-live") === "polite", "the line on what the dialog waits for is not read out politely");
        check(words(el, ".rd-label") === LABEL && nameBox().placeholder === HINT && nameBox().getAttribute("aria-label") === LABEL && nameBox().value === "",
            "the Name box is not PadForge's");
        check(document.activeElement === nameBox(), "the Name box does not have the focus");
        check(register().textContent === REGISTER && register().classList.contains("ember-primary"), "Register is not PadForge's primary button");
        check(!shown(q(".rd-block", el)) && d.TagsBlockVisible === false, "the list shows with no tag registered");
        var foot = qa(".pr-dlg-foot > button", el);
        check(foot.length === 1 && foot[0].textContent === CLOSE, "the foot is not Close alone");
        check(!q(".pr-dlg-close", el), "the dialog has an X, which PadForge's has not");
        out.records.push({ line: 9, file: DLG, check: "the dialog is 560 wide and titled NFC Tags, the box's Title, with PadForge's line under it and no X" });

        // -- A tag read --
        B.step("a tag");
        await reads({ status: READ, uid: UID }, "the tag read");
        check(lit() !== waitFlame, "the flame did not change for the tag");
        check(document.activeElement === nameBox(), "the Name box does not have the focus after the tag");
        out.records.push({ line: 44, file: DLG, check: "the live line reads PadForge's words for a dialog that waits, its flame in the wait color and "
            + "no number, and a tag read gives PadForge's words, the ember flame and the tag's number, read on a fresh connection" });

        // -- Register --
        B.step("Register");
        await B.typeLive(nameBox(), FIRST, "the Name box", 30);
        await B.waitFor(function () { return dlg().NameBoxText === FIRST; }, 4000, "the box to hold the typed name");
        await heardOnce("RegisterButton_Click", REGISTER, function () { return press(register(), REGISTER); });
        await reads({ status: DONE.replace("{0}", FIRST), uid: "" }, "the dialog after Register");
        check(lit() === waitFlame, "the flame does not wait again after Register");
        await B.waitFor(function () { return dlg().NameBoxText === "" && nameBox().value === ""; }, 4000, "the Name box to empty");
        await lists(vm, [FIRST], "the list after Register");
        check(words(dialogEl(), ".rd-block .pr-dlg-head3") === HEAD, "the list's heading is not PadForge's");
        out.records.push({ line: 59, file: DLG, check: "Register is off until a tag is read, and its click sends RegisterButton_Click: the line reads "
            + "PadForge's words with the name, the number goes, the flame waits again, and the Name box is empty" });
        out.records.push({ line: 68, file: DLG, check: "the registered tag stands under Registered with its name, its number and Remove, read on a "
            + "fresh connection, and the block is gone while no tag is registered" });

        // -- The tag's own button, and Enter --
        B.step("Enter");
        await B.waitFor(function () { var t = tag(vm, FIRST); return t && t.IsActive === true && tag(vm, ANY).IsActive === true && drawn(vm); }, 14000,
            "the registered tag's own row to light");
        check(tag(vm, FIRST).Uid === UID && tag(vm, FIRST).Button === 1, "the tag's row is not its number on button 1");
        await reads({ status: READ, uid: UID }, "the tag read again");
        var box = nameBox();
        await B.typeLive(box, SECOND, "the Name box", 30);
        var took = null;
        await heardOnce("NameBox_KeyDown", "Enter", async function () { took = await B.press(box, "Enter", "the Name box"); });
        check(took, "Enter went past the Name box");
        await reads({ status: DONE.replace("{0}", SECOND), uid: "" }, "the dialog after Enter");
        await lists(vm, [SECOND], "the list after Enter");
        check(tag(vm, SECOND).Button === 1, "the tag's new name moved it to another button");
        out.records.push({ line: 55, file: DLG, check: "the Name box sends its text as it is typed, and Enter in it sends NameBox_KeyDown, which "
            + "registers as Register does: the tag takes the new name in the same row and on the same button" });

        // -- Refused --
        B.step("refused");
        var eng = engine(), refused = false;
        if (eng && eng.EnableTwitchChat === false) {
            M.set(eng, "EnableTwitchChat", true);
            await B.sleep(1200);
            check(engine().EnableTwitchChat === false && (await B.fresh()).get(eng.$id, "EnableTwitchChat") === false,
                "the box took a set outside the open dialog");
            refused = true;
        } else {
            out.notes.push("no Twitch Chat switch at false to try a set with");
        }

        // -- Remove --
        B.step("Remove");
        var sent = await heardOnce("RemoveButton_Click", REMOVE, function () { return press(q("button", rows()[0]), REMOVE); });
        check(sent.arg && sent.arg.Uid === UID, "Remove did not send the tag's row");
        await lists(vm, [], "the list after Remove");
        check(document.activeElement === nameBox(), "the Name box does not have the focus after Remove");
        out.records.push({ line: 86, file: DLG, check: "Remove sends RemoveButton_Click with its row, which takes the tag off the list, the box and the "
            + "reader's Test card, read on a fresh connection, and gives the Name box the focus" });

        // -- Close and Escape --
        B.step("close");
        await heardOnce("Cancel", CLOSE, function () { return press(qa(".pr-dlg-foot > button", dialogEl())[0], CLOSE); });
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "Close to close the dialog");
        check((await B.fresh()).get(vm.$id, "RegisterNfcTagDialog") == null, "a fresh connection still reads the dialog after Close");
        check(document.activeElement && document.activeElement.textContent === TOOL, "the focus did not go back to " + TOOL);
        el = await open(vm);
        check(await B.press(nameBox(), "Escape", "the Name box"), "Escape went past the dialog");
        await B.waitFor(function () { return !dlg() && !dialogEl(); }, 8000, "Escape to close the dialog");
        check((await B.fresh()).get(vm.$id, "RegisterNfcTagDialog") == null, "a fresh connection still reads the dialog after Escape");
        out.records.push({ line: 27, file: DLG, check: "Close stands alone in the foot and sends Cancel, which closes the dialog, read on a fresh "
            + "connection, and the focus goes back to Register / Manage NFC Tags. Escape closes it too"
            + (refused ? ". While it is open the box refuses a set outside it, read on a fresh connection" : "") });
        out.ok = true;
    } catch (err) {
        out.ok = false;
        out.error = String(err && err.message || err);
    } finally {
        try {
            var open0 = dlg(), dv = devices();
            if (open0) {
                list(open0.TagListItems).filter(function (t) { return t.Uid === UID; }).forEach(function (t) { M.invoke(open0, "RemoveButton_Click", t); });
                await B.sleep(300);
                M.invoke(open0, "Cancel");
                await B.waitFor(function () { return !dlg(); }, 8000, "the dialog to close in the clean-up");
            }
            if (dv && picked0 && list(dv.Devices).indexOf(picked0) >= 0) M.invoke(dv, "SetPicked", [picked0]);
            location.hash = startHash;
        } catch (err2) {
            out.ok = false;
            out.error = (out.error ? out.error + ", and " : "") + "clean-up: " + String(err2 && err2.message || err2);
        }
    }
    if (!out.ok) out.records = [];
    return out;
})()
