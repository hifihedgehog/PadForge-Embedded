// Clicks the Devices page's SDL Mapping card with a DualSense that one of
// SDL's own drivers reads. SDL names that device's row "*", which stands for
// the device's own name (SDL_GetGamepadName). It proves that the page says
// the device's name in its place: in Read as, and on the first row of Find a
// Mapping, which is the device's own, for the eye and for a screen reader.
// No row of the list shows the star. The gray words of the line Details at
// the panel's foot are whole too. A picked row's key lights are read from the
// box again, since a keyboard's lights can come after its row.
// Needs a DualSense read over HID, the stand-in included, and no controller.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model;
    var out = B.result("Views/DevicesPage.xaml"), vm = null;
    var LQ = String.fromCharCode(0x201C), RQ = String.fromCharCode(0x201D);
    function check(ok, why) { if (!ok) throw new Error(why); }
    function list(v) { return Array.isArray(v) ? v.filter(Boolean) : []; }
    function rowsShown() { return Array.prototype.slice.call(document.querySelectorAll(".sdl-dialog .sdl-pick")); }
    try {
        B.deadline(60000);
        vm = await B.waitFor(function () { var r = M.root(); return r && r.Devices && list(r.Devices.Devices).length && r.Devices; }, 20000, "the devices");
        var el = await B.waitFor(function () {
            return Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-row"), function (r) {
                return r.boxRowView && /DualSense/.test(r.boxRowView.row.DeviceName);
            })[0];
        }, 10000, "the DualSense's row");
        var name = el.boxRowView.row.DeviceName;
        async function pick(row) {
            row.scrollIntoView({ block: "center" });
            await B.sleep(100);
            var r = row.getBoundingClientRect(), x = r.left + 120, y = r.top + r.height / 2;
            await B.mouse("mouseMoved", x, y, 0);
            await B.mouse("mousePressed", x, y, 1);
            await B.mouse("mouseReleased", x, y, 0);
        }
        // The page may open with this row picked. Another one goes first.
        if (vm.SelectedDevice === el.boxRowView.row) {
            await pick(Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-row"), function (r) { return r !== el && r.getClientRects().length; })[0]);
            await B.waitFor(function () { return vm.SelectedDevice && vm.SelectedDevice !== el.boxRowView.row; }, 5000, "another row's pick");
        }
        // The page holds something else on the key lights than the box, as
        // after a keyboard whose lights came or went while it was not picked.
        M.receive({ op: "change", id: el.boxRowView.row.$id, prop: "ShowMapKeyLights", value: true });
        check(el.boxRowView.row.ShowMapKeyLights === true, "the page did not take the change");
        await pick(el);
        var card = await B.waitFor(function () {
            var c = vm.SdlMapping;
            return vm.SelectedDevice === el.boxRowView.row && c && c.ShowCard === true && c.ReadAsText ? c : null;
        }, 10000, "the card");
        await B.waitFor(function () { return el.boxRowView.row.ShowMapKeyLights === false; }, 5000, "the picked row's key lights to be read again");
        await B.sleep(300);
        check(card.ReadAsText === "A gamepad, " + LQ + "*" + RQ, "the box says " + card.ReadAsText + ", so SDL names this device's row and there is nothing to test");
        var said = document.querySelector("#page-devices .dv-sdl .dv-detail-value").textContent;
        check(said === "A gamepad, " + LQ + name + RQ, "Read as says " + said);
        out.notes.push("Read as: " + said);

        // The gray words of the line Details at the panel's foot are whole,
        // on one line or two, in a line as tall as before.
        var hint = document.querySelector("#page-devices .dv-details .fold-hint");
        check(hint.scrollWidth <= hint.clientWidth + 1 && hint.scrollHeight <= hint.clientHeight + 1, "Details' words need " + hint.scrollWidth + " by " + hint.scrollHeight + " and have " + hint.clientWidth + " by " + hint.clientHeight);
        check(hint.closest(".fold-line").getBoundingClientRect().height < 50, "the line Details is " + hint.closest(".fold-line").getBoundingClientRect().height + " tall");
        out.notes.push("Details says " + hint.textContent + " in " + hint.clientWidth + " by " + hint.clientHeight);

        var find = Array.prototype.filter.call(document.querySelectorAll("#page-devices .dv-sdl button"), function (b) { return /^Find a Mapping/.test(b.textContent); })[0];
        check(find && !find.disabled, "no Find a Mapping");
        find.scrollIntoView({ block: "center" });
        B.click(find, "Find a Mapping");
        await B.waitFor(function () { return rowsShown().length > 100; }, 20000, "Find's rows");
        var first = rowsShown()[0], names = rowsShown().map(function (n) { var e = n.querySelector(".pr-cf-name"); return e ? e.textContent : ""; });
        check(names[0] === name, "Find's first row is named " + names[0]);
        check(first.getAttribute("aria-label") === name + ", " + first.querySelector(".pr-cf-detail").textContent, "a screen reader hears " + first.getAttribute("aria-label"));
        check(names.indexOf("*") < 0, "a row of the list still shows a star");
        out.notes.push(names.length + " rows, the first " + first.getAttribute("aria-label"));
        if (window.cdpShot) { window.cdpShot(JSON.stringify({ name: "find" })); await B.sleep(400); }
        M.invoke(vm.SdlMappingDialog, "Cancel");
        await B.waitFor(function () { return !vm.SdlMappingDialog; }, 5000, "the dialog to close");
        out.ok = true;
    } catch (e) {
        out.error = String(e && e.message || e);
        try { if (vm && vm.SdlMappingDialog) M.invoke(vm.SdlMappingDialog, "Cancel"); } catch (x) { out.cleanup = String(x && x.message || x); }
    }
    return out;
})()
