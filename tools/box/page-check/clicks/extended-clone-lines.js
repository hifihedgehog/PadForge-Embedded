// Clone Device 1:1's two lines that need a device of a certain shape, on the
// one Extended slot the box holds (PadPage.xaml.cs 5844-5899 at bb59658c8). The run names
// the two devices, which the box lists already:
//   --set '{"none":N,"more":M,"says":S}'
// N has no axes, buttons or hats, so Clone shows a notice with no action
// (5869-5874). M has more inputs than an Extended controller carries, so the
// confirm has a second paragraph that reads S (5881-5885,
// PassthroughCloneGenerator.cs 41-45). Each is put on the slot alone, as a
// drop on the sidebar's card puts it there. Neither dialog's action is taken
// and the slot's layout stays as it was. It leaves M on the slot, so restore
// the board's settings after it.
(async function () {
    "use strict";
    var B = window.BoxClick, M = window.padforge && window.padforge.model, S = window.BoxShell;
    var args = window.__boxClick || {};
    var out = B.result("Views/PadPage.xaml");
    var failed = 0;
    function check(name, ok, got) {
        out.notes.push((ok ? "ok " : "FAIL ") + name + (got === undefined ? "" : ": " + JSON.stringify(got)));
        if (!ok) failed++;
    }
    function list(v) { return Array.isArray(v) ? v : []; }
    // Strings.resx 2304 and 2307.
    var TITLE = "Clone Device 1:1", NONE = "The selected device exposes no axes, buttons, or hats to clone.";
    try {
        if (!B || !M || !S) throw new Error("the kit, the page's model or the shell is missing");
        B.deadline(args.limitMs || 90000);
        await B.waitFor(function () { var r = M.root(); return r && r.Main && Array.isArray(r.Main.NavControllerItems); }, 20000, "the graph's controllers");
        if (S.navItems().length !== 1) throw new Error("the box lists " + S.navItems().length + " controllers, not 1");
        var pi = S.navItems()[0].PadIndex;
        function pad() { return S.padOf(pi); }
        await B.waitFor(function () { var p = pad(); return p && p.OutputType === "Extended" && p.ExtendedConfig && p; }, 15000, "the Extended slot");
        location.hash = "#/pad/" + (pi + 1);
        var card = await B.waitFor(function () {
            var c = document.querySelector(".pm-ext-card");
            return c && !c.hidden && c.getBoundingClientRect().height > 0 && c;
        }, 15000, "the Extended card");
        function counts() { var c = pad().ExtendedConfig; return [c.Customize === true, c.ThumbstickCount, c.TriggerCount, c.PovCount, c.ButtonCount]; }
        var before = JSON.stringify(counts());
        function selected() { var s = pad().SelectedMappedDevice; return s && typeof s === "object" ? s : null; }

        async function alone(name) {
            var row = list(M.root().Devices.Devices).filter(function (r) { return r && r.ProductName === name; })[0];
            if (!row) throw new Error("the box lists no device named " + name);
            for (var i = 0; i < 4 && list(pad().MappedDevices).length; i++) {
                var had = list(pad().MappedDevices).length;
                M.invoke(pad(), "UnassignDeviceRequested", { Device: pad().MappedDevices[0].InstanceGuid });
                await B.waitFor(function () { return list(pad().MappedDevices).length < had; }, 10000, "a device off the slot");
            }
            M.invoke(M.root(), "OnSidebarCardDrop", { PadIndex: pi, Devices: [{ $ref: row.$id }] });
            await B.waitFor(function () { return list(pad().MappedDevices).length === 1 && selected() && selected().Name.indexOf(name) >= 0; }, 10000, name + " on the slot");
            await B.sleep(500);
        }
        async function clone() {
            card.querySelector("button.pm-ext-clone").click();
            var d = await B.waitFor(function () { var c = pad().ConfirmDialog; return c && typeof c === "object" && c; }, 10000, "the dialog");
            var frame = await B.waitFor(function () { return document.querySelector(".pr-dialog.cf-dialog"); }, 5000, "the dialog drawn");
            await B.sleep(300);
            return { d: d, frame: frame, text: (frame.querySelector(".pr-dlg-subtitle") || {}).textContent };
        }
        async function dismiss(frame) {
            var b = Array.prototype.filter.call(frame.querySelectorAll("button.pr-dlg-button"), function (x) { return !x.classList.contains("ember-primary"); })[0];
            b.click();
            await B.waitFor(function () { return !pad().ConfirmDialog && !document.querySelector(".pr-dialog.cf-dialog"); }, 10000, "the dialog closed");
        }

        B.step("a device with no inputs");
        await alone(args.none);
        var one = await clone();
        check("a device with no inputs gets PadForge's notice, with no action (5869-5874)",
            one.d.Title === TITLE && one.text === NONE && one.d.ActionButtonVisible === false && !one.frame.querySelector("button.ember-primary"), one.text);
        await dismiss(one.frame);

        B.step("a device with more inputs than fit");
        await alone(args.more);
        var two = await clone();
        var parts = String(two.text).split("\n\n");
        check("the confirm for a device with more inputs has a second paragraph (5881-5885)", parts.length === 2 && parts[1] === args.says, parts[1]);
        check("its first paragraph names what the slot gets, and Clone is its action",
            /The layout becomes 8 axes, 128 buttons, and 4 POVs,/.test(parts[0]) && two.d.ActionButtonVisible === true && !!two.frame.querySelector("button.ember-primary"), parts[0]);
        await dismiss(two.frame);
        check("neither changed the slot's layout", JSON.stringify(counts()) === before, counts());
        out.notes.push(failed ? failed + " of the checks failed" : "every check passed");
        out.ok = failed === 0;
    } catch (e) { out.ok = false; out.error = String(e && e.message || e); }
    return out;
})()
