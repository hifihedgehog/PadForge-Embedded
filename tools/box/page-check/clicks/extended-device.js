// Drives Controller Presets' part for a connected controller
// (pages/pad-presets.js, ManageProfilesDialog.xaml 109-120) on the one
// Extended slot extended-present.js made, or on one it makes with no device
// with '"make": true'. --set names the phase:
//   {"phase":"import","name":N,"detail":D,"id":I} opens the dialog, checks
//   the count line and the pick it opens with (ManageProfilesDialog.xaml.cs
//   257-313), opens the picker's list, which has the box read the devices
//   again (321), picks the device named N whose line under it is D, and
//   opens the list once more, which keeps the pick. Import then makes the
//   preset I, which closes the dialog and goes on the slot (344-369,
//   PadPage.xaml.cs 5821-5832 at bb59658c8). It opens the dialog again, exports the
//   preset and hands back its ids, kind, bus and descriptor, to be held
//   against the device's. With "effects":E the device is a force feedback
//   one that says it holds E effects, and the preset has to say the same
//   (HMDeviceExtractor.cs 188-205 at HIDMaestro 7c4df7cd1).
//   {"phase":"present","id":I,"device":N} picks the preset I on the slot,
//   turns Customize off, so that the slot presents the preset as it is
//   (Strings.resx, Extended Customize's tooltip), and puts the connected
//   device N on the slot when it holds none, so that it goes live. What the
//   slot presents is read where it arrives: on the computer, or in the log of
//   a box with no port of its own (CoreCheck, REPORT DESCRIPTOR).
//   {"phase":"gone","name":N,"detail":D,"wait":MS} picks the device, waits
//   MS while the run takes the device away, and presses Import. The line
//   says why nothing came of it, and the focus is back on Import (125-126).
//   {"phase":"close","name":N,"detail":D,"preset":JSON,"ids":[...]} closes
//   the dialog while an import runs, once from a file and once from the
//   device. Nothing is stored and the slot keeps its preset (358, 246-250).
//   {"phase":"refused","files":[{"json":J,"says":S}]} imports each file and
//   checks that the line starts with S and that nothing is stored.
//   {"phase":"unread","wait":MS} hands the box a file, waits MS while the
//   run takes every right to it away (chmod 000), and imports it. The line
//   says the read failed (207-216). A file taken off the board instead
//   leaves the dialog as it was, since the box's token then finds nothing
//   (model/Transfers.cs, TakeUpload).
//   {"phase":"problem","id":I,"says":S} checks that the row of the stored
//   preset I shows a line that starts with S (71-85 of the XAML), and that
//   the preset is in no picker.
// It hands back booleans, numbers, PadForge's lines and the test presets'
// own values. It leaves the settings changed, so restore the board's
// settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/ManageProfilesDialog.xaml");
    var failed = 0;
    function check(name, ok, got) {
        out.notes.push((ok ? "ok " : "FAIL ") + name + (got === undefined ? "" : ": " + JSON.stringify(got)));
        if (!ok) failed++;
    }
    function list(v) { return Array.isArray(v) ? v : []; }
    var ELLIPSIS = String.fromCharCode(0x2026);
    var CHECKING = "Checking the preset" + ELLIPSIS;
    var pi = -1, anchorClick = HTMLAnchorElement.prototype.click;
    function pad() { return S.padOf(pi); }
    function settings() { var r = M.root(); return r && r.Main && r.Main.Settings; }
    function dlg() { var s = settings(); return s && s.ManageProfilesDialog || null; }
    function win() { var f = document.querySelector(".mp-dialog"); return f && f.isConnected ? f : null; }
    function part(sel) { var f = win(); return f && f.querySelector(sel); }
    function status() { var n = part(".mp-status"); return n ? n.textContent : null; }
    function select() { return part("select.mp-device"); }
    function box() { return part(".ui-combo.mp-device"); }
    function importButton() { return part(".mp-device-import"); }
    function fileButton() { return part(".ui-button.mp-button"); }
    function closeButton() { return part(".pr-dlg-foot .pr-dlg-button"); }
    function rowFor(id) {
        var f = win();
        return f ? Array.prototype.filter.call(f.querySelectorAll(".mp-row"), function (r) {
            var x = r.querySelector(".mp-id");
            return x && x.textContent === id;
        })[0] || null : null;
    }
    function closed() { return !dlg() && !win(); }
    function rowsNow() { return list(dlg() && dlg().DeviceListItems); }
    function placeOf(name, detail) {
        var at = -1;
        rowsNow().forEach(function (r, i) { if (at < 0 && r.DisplayName === name && r.DetailLine === detail) at = i; });
        return at;
    }
    async function openDialog() {
        var btn = document.querySelector(".pm-ext-card .pm-ext-import");
        B.reachable(btn, "Controller Presets" + ELLIPSIS);
        B.click(btn, "Controller Presets" + ELLIPSIS);
        await B.waitFor(function () { return dlg() && win(); }, 10000, "the dialog");
        await B.waitFor(function () { return /^Found /.test(status() || ""); }, 10000, "the count line");
        await B.sleep(300);
    }
    async function pickDevice() {
        var at = placeOf(args.name, args.detail);
        if (at < 0) throw new Error("the picker lists no such device: " + JSON.stringify(rowsNow().map(function (r) { return [r.DisplayName, r.DetailLine]; })));
        await B.comboPick(select(), function (o) { return o.textContent === args.name && o.getAttribute("data-description") === args.detail; }, "the devices");
        await B.waitFor(function () { return dlg() && dlg().DeviceListSelectedIndex === placeOf(args.name, args.detail); }, 8000, "the box to take the pick");
    }
    async function closeDialog() {
        B.click(closeButton(), "Close");
        await B.waitFor(closed, 8000, "the dialog to close");
    }
    async function upload(text, name) {
        var r = await fetch("/transfer/", {
            method: "POST", credentials: "same-origin", cache: "no-store",
            headers: { "X-PadForge-File": encodeURIComponent(name), "X-PadForge-Open": "1" },
            body: new File([text], name, { type: "application/json" })
        });
        if (r.status !== 200) throw new Error("the box took no file: " + r.status);
        return (await r.json()).token;
    }
    function idle() { return fileButton() && !fileButton().disabled && status() !== CHECKING; }

    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 150000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (args.make === true && S.navItems().length === 0) {
            if (S.expectMove) S.expectMove(false);
            M.invoke(M.root(), "CreateController", { Type: "Extended", Device: null });
            await B.waitFor(function () { return S.navItems().length === 1; }, 10000, "the controller in the sidebar");
        }
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        pi = S.navItems()[0].PadIndex;
        await B.waitFor(function () { var p = pad(); return p && p.OutputType === "Extended" && p.ExtendedConfigBar && p; }, 15000, "the Extended slot's card");
        location.hash = "#/pad/" + (pi + 1);
        await B.waitFor(function () {
            var c = document.querySelector(".pm-ext-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c.querySelector(".pm-ext-import");
        }, 15000, "the Extended card");
        var before = pad().ProfileId;
        if (args.phase === "present") {
            if (before !== args.id) M.set(pad(), "ProfileId", args.id);
            await B.waitFor(function () { return pad().ProfileId === args.id; }, 8000, "the slot to take the preset");
            check("the slot's preset choices hold it", list(pad().PresetChoices).some(function (c) { return c && c.Id === args.id; }));
            M.set(pad().ExtendedConfig, "Customize", false);
            await B.waitFor(function () { return pad().ExtendedConfig.Customize === false; }, 8000, "Customize to go off");
            if (!list(pad().MappedDevices).length) {
                var on = list(M.root().Devices.Devices).filter(function (r) { return r && r.IsOnline === true && r.ProductName === args.device; })[0];
                if (!on) throw new Error("no connected device is named " + args.device);
                M.invoke(M.root(), "OnSidebarCardDrop", { PadIndex: pi, Devices: [{ $ref: on.$id }] });
            }
            await B.waitFor(function () { return list(pad().MappedDevices).length > 0; }, 8000, "the device on the slot");
            await B.sleep(args.wait || 5000);
            check("the slot holds the preset with Customize off", pad().ProfileId === args.id && pad().ExtendedConfig.Customize === false);
        } else {
            await openDialog();
        }

        if (args.phase === "present") {
            out.notes.push("the slot holds " + JSON.stringify(list(pad().MappedDevices).map(function (d) { return d.Name; })));
        } else if (args.phase === "import") {
            B.step("the part as it opens");
            var rows = rowsNow(), d = dlg();
            var n = rows.length;
            out.notes.push("the picker lists " + n + ": " + JSON.stringify(rows.map(function (r) { return [r.DisplayName, r.DetailLine]; })));
            check("the count line reads PadForge's words (276-277)", status() === (n === 1 ? "Found 1 HID interface." : "Found " + n + " HID interfaces."), status());
            var heads = Array.prototype.map.call(win().querySelectorAll(".pr-dlg-head3"), function (x) { return x.textContent; });
            check("the heading, the picker's name and Import are PadForge's (110-119)", heads.indexOf("Import from a Connected Device") >= 0
                && box().getAttribute("aria-label") === "Import from a Connected Device" && importButton().textContent === "Import");
            check("Import stands 10 after the picker, which fills the row (112-117)",
                Math.round(importButton().getBoundingClientRect().left - box().getBoundingClientRect().right) === 10
                && Math.round(importButton().getBoundingClientRect().right) === Math.round(importButton().parentNode.getBoundingClientRect().right),
                [box().offsetWidth, importButton().offsetWidth]);
            var first = -1;
            rows.forEach(function (r, i) { if (first < 0 && /, (Joystick|Gamepad|Multi-axis controller)(,|$)/.test(r.DetailLine)) first = i; });
            check("the first joystick, gamepad or multi-axis device is picked, else the first device (300-313)",
                d.DeviceListSelectedIndex === (first >= 0 ? first : n ? 0 : -1), d.DeviceListSelectedIndex);
            check("the closed picker shows the picked device's name alone (28-30)",
                box().querySelector(".ui-combo-text").textContent === (rows[d.DeviceListSelectedIndex] || {}).DisplayName);
            check("Import takes a click with a device picked (315-318)", n > 0 && !importButton().disabled && d.ImportButtonIsEnabled === true);
            check("Import from File still holds the focus (96)", document.activeElement === fileButton());

            B.step("the list and a pick");
            var was = rowsNow();
            await B.openList(box(), "the devices");
            var popup = await B.listAtRest("the devices");
            await B.waitFor(function () { return rowsNow() !== was; }, 8000, "the box to read the devices again");
            await B.sleep(300);
            var items = Array.prototype.map.call(popup.querySelectorAll(".ui-combo-item"), function (it) {
                var look = it.querySelector(".mp-device-look");
                return look && look.children.length === 2 ? [look.children[0].textContent, look.children[1].textContent] : null;
            });
            check("opening the list reads the devices again, and each item is its name over its line (31-38, 321)",
                JSON.stringify(items) === JSON.stringify(rowsNow().map(function (r) { return [r.DisplayName, r.DetailLine]; })));
            check("the count line stays as it was (255-256)", /^Found /.test(status()));
            box().click();
            await B.waitFor(function () { return !document.querySelector(".ui-combo-popup:not(.closing)"); }, 3000, "the list to close");
            await pickDevice();
            check("the pick goes to the box", dlg().DeviceListSelectedIndex === placeOf(args.name, args.detail), dlg().DeviceListSelectedIndex);
            was = rowsNow();
            await B.openList(box(), "the devices");
            await B.listAtRest("the devices");
            await B.waitFor(function () { return rowsNow() !== was; }, 8000, "the box to read the devices once more");
            await B.sleep(600);
            check("a refill keeps the pick (271-274)", dlg().DeviceListSelectedIndex === placeOf(args.name, args.detail)
                && select().selectedIndex === dlg().DeviceListSelectedIndex);
            box().click();
            await B.waitFor(function () { return !document.querySelector(".ui-combo-popup:not(.closing)"); }, 3000, "the list to close again");

            B.step("Import");
            var seen = { off: false, picker: false, file: false, checking: false };
            var watch = new MutationObserver(function () {
                if (importButton() && importButton().disabled) seen.off = true;
                if (box() && box().disabled) seen.picker = true;
                if (fileButton() && fileButton().disabled) seen.file = true;
                if (status() === CHECKING) seen.checking = true;
            });
            watch.observe(win(), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["disabled"] });
            B.click(importButton(), "Import");
            await B.waitFor(function () { return closed() || (idle() && !/^Found /.test(status())); }, 60000, "the import's end");
            watch.disconnect();
            if (!closed()) check("the import went through", false, status());
            check("while it ran, Import, the picker and Import from File were off and the line said so (113-127)",
                seen.off && seen.picker && seen.file && seen.checking, seen);
            check("the import closes the dialog (359-360)", closed());
            await B.waitFor(function () { return pad().ProfileId === args.id; }, 10000, "the slot to take the preset");
            check("the slot takes the preset (PadPage.xaml.cs 5821-5832)", pad().ProfileId === args.id && before !== args.id);
            await B.sleep(1500);
            check("the slot's preset choices hold it", list(pad().PresetChoices).some(function (c) { return c && c.Id === args.id; }));

            B.step("the preset's file");
            await openDialog();
            var row = await B.waitFor(function () { return rowFor(args.id); }, 8000, "the preset's row");
            check("the list holds it with the device's name and no problem", row.querySelector(".mp-name").textContent === args.name
                && row.querySelector(".mp-problem").hidden);
            var caught = [];
            HTMLAnchorElement.prototype.click = function () { caught.push(this.getAttribute("href")); };
            B.click(row.querySelector(".mp-small:not(.danger)"), "the row's Export");
            await B.waitFor(function () { return caught.length; }, 15000, "the box's file");
            HTMLAnchorElement.prototype.click = anchorClick;
            var got = JSON.parse(await (await fetch(caught[0], { cache: "no-store" })).text());
            out.notes.push("PRESET " + JSON.stringify({
                id: got.id, name: got.name, vid: got.vid, pid: got.pid, type: got.type, connection: got.connection,
                productString: got.productString, manufacturerString: got.manufacturerString, deviceModelFrom: got.deviceModelFrom
            }));
            out.notes.push("DESCRIPTOR " + got.descriptor);
            if (args.effects) {
                var pool = got.featureStubs && list(got.featureStubs.reports)[0];
                check("the preset holds as many effects as the device says", !!pool && parseInt(String(pool.data).substr(6, 2), 16) === args.effects, pool && pool.data);
            }
            await closeDialog();
            // The save follows the change after a delay.
            await B.sleep(5000);
        } else if (args.phase === "gone") {
            await pickDevice();
            await B.sleep(args.wait || 5000);
            importButton().focus();
            B.click(importButton(), "Import");
            await B.waitFor(function () { return idle() && !/^Found /.test(status()); }, 60000, "the import's end");
            check("the line says the device is gone (362-367)", /^Extract failed: Device at path '\/dev\/hidraw\d+' is no longer connected\.$/.test(status()), status());
            await B.waitFor(function () { return document.activeElement === importButton(); }, 3000, "the focus on Import");
            check("the focus is back on Import (125-126)", document.activeElement === importButton());
            check("the dialog stays open and nothing was stored", !!dlg() && pad().ProfileId === before);
            check("the list keeps the device until it is opened again", placeOf(args.name, args.detail) >= 0);
            await B.openList(box(), "the devices");
            await B.listAtRest("the devices");
            // The box sends the rows it has as the list opens and the new
            // ones once it has read the devices.
            await B.waitFor(function () { return placeOf(args.name, args.detail) < 0; }, 8000, "the box to read the devices again");
            check("the list opened again has lost the device", placeOf(args.name, args.detail) < 0);
            box().click();
            await B.sleep(500);
            await closeDialog();
        } else if (args.phase === "close") {
            var ids = list(args.ids);
            // The box takes the two calls one after the other, so Close comes
            // while the import's first await is out (206 and 350).
            var token0 = await upload(args.preset, "padforge-close.json");
            M.invoke(dlg(), "ImportFromFileButton_Click", { token: token0 });
            await closeDialog();
            check("Close closes the dialog while a file's import runs", closed());
            await openDialog();
            await pickDevice();
            B.click(importButton(), "Import");
            await closeDialog();
            check("Close closes the dialog while a device's import runs", closed());
            await B.sleep(12000);
            await openDialog();
            check("neither import stored a preset (246-250)", ids.length === 2 && ids.every(function (i) { return !rowFor(i); }), ids);
            check("the slot kept its preset, and no choice holds the two", pad().ProfileId === before
                && !list(pad().PresetChoices).some(function (c) { return c && ids.indexOf(c.Id) >= 0; }));
            await closeDialog();
        } else if (args.phase === "refused") {
            var count = win().querySelectorAll(".mp-row").length;
            var files = list(args.files);
            for (var i = 0; i < files.length; i++) {
                var line = status(), given = await upload(files[i].json, "padforge-refused.json");
                M.invoke(dlg(), "ImportFromFileButton_Click", { token: given });
                await B.waitFor(function () { return status() !== line && idle(); }, 60000, "the import's end");
                check("the line says why file " + (i + 1) + " was refused (373-378)", status().indexOf(files[i].says) === 0, status());
            }
            check("nothing was stored", win().querySelectorAll(".mp-row").length === count && pad().ProfileId === before);
            await closeDialog();
            check("Close leaves the slot's preset (336-337)", pad().ProfileId === before);
        } else if (args.phase === "unread") {
            var token = await upload("{}", "padforge-unread.json");
            await B.sleep(args.wait || 4000);
            M.invoke(dlg(), "ImportFromFileButton_Click", { token: token });
            await B.waitFor(function () { return idle() && !/^Found /.test(status()); }, 60000, "the import's end");
            check("the line says the read failed (207-216)", /^Read failed: \S/.test(status()), status().replace(/'[^']*'/g, "'PATH'"));
            await closeDialog();
        } else if (args.phase === "problem") {
            var bad = await B.waitFor(function () { return rowFor(args.id); }, 8000, "the stored preset's row");
            var why = bad.querySelector(".mp-problem");
            check("the row says why HIDMaestro left it out (71-85)", !why.hidden && why.getBoundingClientRect().height > 0
                && why.textContent.indexOf(args.says) === 0, why.textContent);
            check("no picker offers it", !list(pad().PresetChoices).some(function (c) { return c && c.Id === args.id; }));
            check("its row still offers Export and Delete", bad.querySelectorAll("button:not(:disabled)").length === 2);
            await closeDialog();
        } else {
            throw new Error("no phase named " + args.phase);
        }
        out.notes.push(failed ? failed + " of the checks failed" : "every check passed");
        out.ok = failed === 0;
    } catch (e) {
        out.error = String(e && e.message || e);
    } finally {
        HTMLAnchorElement.prototype.click = anchorClick;
        if (dlg()) setTimeout(function () { if (dlg()) M.invoke(dlg(), "CloseButton_Click"); }, 300);
    }
    return out;
})();
